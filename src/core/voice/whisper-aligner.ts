/**
 * Word times from faster-whisper, if it is installed.
 *
 * An external tool like ffmpeg, Chromium and edge-tts, and found the same way:
 * nothing here is in `package.json`, nothing is downloaded on anyone's behalf,
 * and `doctor` says how to install it when it is missing. A project renders
 * perfectly well without it — the words are placed from where the speech is
 * instead, which is what #275 does.
 *
 *   uv venv --python 3.12 ~/.local/share/formercial-aligner/.venv
 *   uv pip install --python ~/.local/share/formercial-aligner/.venv/bin/python faster-whisper
 *
 * The audio is decoded by ffmpeg and handed over as samples rather than as a
 * file. faster-whisper would happily open the file itself, but it does that
 * through PyAV, whose versions disagree with each other about `av.open`; a
 * recent one raises `TypeError: open() got an unexpected keyword argument
 * 'metadata_errors'` and aligns nothing. ffmpeg is already a hard requirement
 * here, it reads every format a recording might arrive in, and decoding with
 * it takes that whole dependency out of the path.
 */
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Word } from '@/core/project/timeline'
import type { Aligner } from './aligner'
import { timesFromHeard } from './aligner'
import type { Check } from './provider'

/** Where the venv lives unless `FORMERCIAL_ALIGNER` says otherwise. */
const defaultPython = () =>
  join(homedir(), '.local', 'share', 'formercial-aligner', '.venv', 'bin', 'python')

const python = () => process.env.FORMERCIAL_ALIGNER || defaultPython()

/**
 * Which model to load. `base` is about 140 MB and good enough for timing:
 * the words themselves come from the script, so all that is wanted here is
 * where they fall.
 */
const model = () => process.env.FORMERCIAL_ALIGNER_MODEL || 'base'

/** Sample rate whisper expects. */
const RATE = 16000

/**
 * Read f32 samples on stdin, print one JSON array of words.
 *
 * Inline rather than a file: a script on disk would have to be found at
 * runtime and listed in the published package, and this is twelve lines.
 */
const PROGRAM = `
import sys, json
import numpy as np
from faster_whisper import WhisperModel
audio = np.frombuffer(sys.stdin.buffer.read(), dtype=np.float32)
model = WhisperModel(sys.argv[1], device="cpu", compute_type="int8")
segments, _ = model.transcribe(audio, word_timestamps=True, language=sys.argv[2])
out = [
    {"text": w.word, "start": round(w.start, 3), "end": round(w.end, 3)}
    for s in segments
    for w in (s.words or [])
]
json.dump(out, sys.stdout)
`

/**
 * Run the interpreter on a program, out of reach of the project folder.
 *
 * `-I` is isolated mode, and it is the whole point of this function. Python
 * puts the working directory on `sys.path` for `-c`, and formercial's working
 * directory is a project folder — a thing people pass around, hand to an
 * agent, or check into a repository. A file named `numpy.py` sitting beside a
 * `project.json` would be imported in place of the real one and its top level
 * would run, which is arbitrary code execution from opening someone's project.
 * Isolated mode drops the working directory from `sys.path` and ignores
 * `PYTHONPATH` and the user site directory with it. The venv's own packages
 * still resolve, because they come from the interpreter's prefix rather than
 * from either of those.
 *
 * `cwd` is a fresh empty directory for the same reason one step further out:
 * a model name is also allowed to be a path, so a folder in the project named
 * `base` would otherwise be loaded as a model.
 */
async function run(
  file: string,
  args: string[],
  input?: Buffer,
  seconds = 600,
): Promise<{ code: number; out: string; err: string }> {
  const nowhere = await mkdtemp(join(tmpdir(), 'formercial-aligner-'))
  try {
    return await spawn(file, ['-I', ...args], nowhere, input, seconds)
  } finally {
    await rm(nowhere, { recursive: true, force: true })
  }
}

function spawn(
  file: string,
  args: string[],
  cwd: string,
  input?: Buffer,
  seconds = 600,
): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = execFile(
      file,
      args,
      { cwd, timeout: seconds * 1000, maxBuffer: 64 * 1024 * 1024 },
      (error, out, err) =>
        resolve({
          code: error ? ((error as { code?: number }).code ?? 1) : 0,
          out: String(out),
          err: String(err),
        }),
    )
    if (input) {
      child.stdin?.on('error', () => {})
      child.stdin?.end(input)
    }
  })
}

/** The recording as the 16 kHz mono float samples whisper wants. */
async function decode(file: string): Promise<Buffer | undefined> {
  const { code, out } = await new Promise<{ code: number; out: Buffer }>((resolve) => {
    const child = execFile(
      'ffmpeg',
      [
        // Local files only, as every other ffmpeg call here does it: a crafted
        // recording must not be able to make ffmpeg fetch anything.
        '-protocol_whitelist',
        'file,pipe',
        '-v',
        'error',
        '-i',
        file,
        '-ac',
        '1',
        '-ar',
        String(RATE),
        '-f',
        'f32le',
        '-',
      ],
      { encoding: 'buffer', timeout: 300_000, maxBuffer: 512 * 1024 * 1024 },
      (error, stdout) =>
        resolve({ code: error ? ((error as { code?: number }).code ?? 1) : 0, out: stdout }),
    )
    child.on('error', () => resolve({ code: 1, out: Buffer.alloc(0) }))
  })
  return code === 0 && out.length ? out : undefined
}

export const whisperAligner: Aligner = {
  name: 'faster-whisper',
  async check(): Promise<Check> {
    const { code } = await run(python(), ['-c', 'import faster_whisper, numpy'], undefined, 60)
    return code === 0
      ? { ok: true, missing: [] }
      : {
          ok: false,
          missing: [
            `faster-whisper, for word-accurate captions on recordings. Install it with: uv venv --python 3.12 ~/.local/share/formercial-aligner/.venv && uv pip install --python ~/.local/share/formercial-aligner/.venv/bin/python faster-whisper. Set FORMERCIAL_ALIGNER to use a different interpreter. Without it, a recording's words are placed from where its speech is, which is close but not exact.`,
          ],
        }
  },
  async align(file: string, text: string): Promise<Word[] | undefined> {
    const script = text.trim().split(/\s+/).filter(Boolean)
    if (!script.length) return []
    const audio = await decode(file)
    if (!audio) return undefined
    const { code, out } = await run(python(), ['-c', PROGRAM, model(), 'en'], audio)
    if (code !== 0) return undefined
    let heard: Word[]
    try {
      const parsed: unknown = JSON.parse(out)
      if (!Array.isArray(parsed)) return undefined
      heard = parsed.filter(
        (w): w is Word =>
          !!w &&
          typeof (w as Word).text === 'string' &&
          Number.isFinite((w as Word).start) &&
          Number.isFinite((w as Word).end),
      )
    } catch {
      return undefined
    }
    if (!heard.length) return undefined
    // f32 samples: four bytes each, one channel, at the rate we asked for.
    return timesFromHeard(script, heard, audio.length / 4 / RATE)
  },
}
