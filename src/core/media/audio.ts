// The ffmpeg filter graph for the soundtrack. Input 0 is the picture, inputs
// 1..n are the scene clips in `inputs` order, and the music (if any) is at
// `music.input`. The graph ends in [aout].
import type { Timeline } from '@/core/project/timeline'

/**
 * Every source is brought to one format before anything mixes it. `amix` and
 * `sidechaincompress` negotiate a single format across all their inputs, so
 * without this the lowest common denominator wins: edge-tts is 24 kHz mono and
 * would drag the music bed — and a 48 kHz recording — down with it, leaving the
 * whole soundtrack mono and cut off above 12 kHz.
 */
const FORMAT = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo'

/**
 * The master chain, last before [aout].
 *
 * Platforms normalise to about -14 LUFS and only ever turn a video down, so a
 * quieter render stays quieter than everything around it and the viewer reaches
 * for the volume. A real en-US-AvaNeural clip measures -20.8 LUFS.
 *
 * The limiter is the true-peak ceiling: `amix` sums with `normalize=0`, so the
 * mix can clip while the ducker's 20 ms attack is still opening. It matters more
 * once scenes can carry their own sound effects, which have no non-overlap
 * guarantee at all.
 *
 * `loudnorm` emits 192 kHz whatever goes in, so the resample after it is not
 * optional.
 *
 * ponytail: single-pass loudnorm, which lands within about 1 LU on speech.
 * Two-pass linear mode is exact but has to measure the whole mix first; worth it
 * once the audio is built in its own pass rather than muxed onto a finished
 * picture.
 *
 * Kept in two pieces because a music-only render sets its own level between
 * them: normalising after `volume` would simply undo it.
 */
const NORMALISE = 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000'
const CEILING = 'alimiter=limit=0.95:level=disabled'

/**
 * The bed is looped to outlast the picture and then cut by `-t`, so without this
 * it starts abruptly on frame 0 and is chopped off mid-note at the end.
 *
 * Placed after the normaliser, not before it: single-pass `loudnorm` adapts as
 * it goes, so a fade underneath it gets partly lifted back out. Last before the
 * ceiling, the shape is final.
 *
 * Applying it to the whole mix rather than to the bed alone costs nothing — a
 * project holds silent padding at each end, which is what these seconds are —
 * and it keeps the fade from being undone by the master chain.
 *
 * A short render has no room for the full 1 s and 1.5 s. Held to a sixth of the
 * running time each: a third would leave a 3 s render fading for two of its
 * three seconds, which measurably drags its delivered loudness down.
 */
function fades(total: number): string {
  const inSec = Math.min(1, total / 6)
  const outSec = Math.min(1.5, total / 6)
  const start = Math.max(inSec, total - outSec)
  return `afade=t=in:st=0:d=${inSec.toFixed(3)},afade=t=out:st=${start.toFixed(3)}:d=${outSec.toFixed(3)}`
}

/**
 * The bed's source, before anything is done to it.
 *
 * A track shorter than the picture has to repeat. Concatenating it to itself —
 * which is what `-stream_loop` does — clicks at every seam unless the track
 * happens to begin and end at a zero crossing, and a phrase cut in half is
 * audible even when it doesn't. `acrossfade` needs two streams to overlap, so
 * the copies are separate inputs, chained.
 *
 * `copies` of 1 means the track already outlasts the picture, or that there are
 * too many seams to be worth this, and the caller is looping it at the demuxer
 * instead.
 */
function bedSource(
  music: { input: number; copies: number; overlap: number },
  tag = '',
): {
  parts: string[]
  label: string
} {
  if (music.copies < 2) return { parts: [], label: `[${music.input}:a]` }
  const parts: string[] = []
  for (let i = 0; i < music.copies; i++) parts.push(`[${music.input + i}:a]${FORMAT}[c${tag}${i}]`)
  let left = `[c${tag}0]`
  for (let i = 1; i < music.copies; i++) {
    const out = i === music.copies - 1 ? `[bedsrc${tag}]` : `[x${tag}${i}]`
    // Triangular on both sides: equal-gain, so the overlap doesn't dip.
    parts.push(`${left}[c${tag}${i}]acrossfade=d=${music.overlap.toFixed(3)}:c1=tri:c2=tri${out}`)
    left = out
  }
  return { parts, label: `[bedsrc${tag}]` }
}

/**
 * Room tone, under everything.
 *
 * edge-tts bakes about 0.255 s of leading and 0.36 s of trailing digital zero
 * into every clip, and `pauseSeconds` adds its own on top: roughly 1.9 s of
 * mathematically exact silence at a scene boundary. Exact zero does not sound
 * like a quiet room, it sounds like the audio dropped out — most of all after a
 * voice with any noise floor at all, and on headphones.
 *
 * Pink rather than white: white at this level is a thin hiss, pink sits under
 * the voice without drawing attention.
 *
 * `amplitude` 0.007 measures RMS -60.2 dBFS (peak -48.3, integrated -57.8 LUFS).
 * The filter's `amplitude` is linear and not a level, so that number comes from
 * measuring rather than from arithmetic.
 *
 * `seed` is not optional: with the default -1 the same command gives different
 * samples on every run, which would break the render contract that the same
 * project gives the same file.
 *
 * It goes after the normaliser, like the music-only volume, because `loudnorm`
 * would otherwise take a silent project's tone as the whole programme and lift
 * it to -14 LUFS. It is also deliberately not faded: the held silence at each
 * end is exactly where exact zero is most audible.
 */
const TONE = (total: number) =>
  `anoisesrc=color=pink:amplitude=0.007:seed=1:duration=${total}:sample_rate=48000,${FORMAT}`

/** Lay the room tone under a finished chain and close it off with the ceiling. */
function delivered(total: number, chain: string): string[] {
  return [
    `${chain}[mixed]`,
    `${TONE(total)}[tone]`,
    `[mixed][tone]amix=inputs=2:normalize=0:duration=longest,${CEILING}[aout]`,
  ]
}

/**
 * A sound moved across the stereo picture, as a filter: nothing when it is
 * centred.
 *
 * Constant power, so the two channels' squares always sum to the same thing
 * wherever the sound sits: a linear pan dips about 3 dB in the middle, and a
 * sound panning across the frame would be heard to get quieter halfway and
 * louder again.
 *
 * Normalised to the centre, where the gains are 1 and the filter is left out
 * altogether. Plain cos/sin peaks at 0.707 there, which is 3 dB under an
 * unpanned sound — so `pan: 0.001`, a position no one can hear, would have made
 * a hit audibly quieter than `pan: 0`.
 *
 * Each channel keeps its own content and is only scaled, so a stereo file
 * leaning right is not folded to mono on the way.
 *
 * Deliberately not HRTF or sofalizer: that collapses on phone speakers, which
 * is where most of this is watched.
 */
export function placed(pan: number): string {
  const x = Math.min(1, Math.max(-1, pan))
  if (x === 0) return ''
  const angle = ((x + 1) * Math.PI) / 4
  const l = (Math.SQRT2 * Math.cos(angle)).toFixed(3)
  const r = (Math.SQRT2 * Math.sin(angle)).toFixed(3)
  return `pan=stereo|c0=${l}*c0|c1=${r}*c1,`
}

/** Where the ducker starts working, as a linear amplitude: -30.46 dBFS. */
const THRESHOLD = 0.03

/**
 * How long the bed takes to come back once the voice stops.
 *
 * 300 ms, which this was, is shorter than the pauses inside real speech: a
 * measured clip holds 0.50 s of silence inside one sentence. With a 0.5 s gap the
 * bed rose 11.9 dB and ducked again — it un-ducked completely and came back,
 * which is what pumping is. At 800 ms the same gap gives 6.2 dB.
 *
 * ponytail: a hold before the release would keep the duck flat through a short
 * gap and still recover quickly after the last word, which is what a dialogue
 * ducker does. `sidechaincompress` has no hold, so that needs a gate driving a
 * volume expression instead. Worth it only if 800 ms still pumps on real speech.
 */
const RELEASE = 800

/**
 * How far a normalised key sits above the threshold, in dB, fitted to measurement.
 *
 * Arithmetic from the levels alone under-predicts, because the compressor follows
 * peaks while this is fitted against RMS. Measured reduction for a key normalised
 * to -15.2 dBFS: 5.4 dB at ratio 1.5, 10.9 at 2.86, 14.2 at 6, 16.2 at 20. The
 * value below reproduces those within 0.3 dB.
 */
const HEADROOM_DB = 16.8

/**
 * `duck` is how much of the bed is left while the voice is talking — 0.35 means
 * it drops to about a third — which is what the name has always implied and what
 * it now does. It used to be handed to `sidechaincompress` as its ratio, and a
 * ratio is not an amount: the reduction it produced depended on how loud the clip
 * happened to be, so the same project ducked by 7 dB under one voice and 18 dB
 * under another.
 *
 * With the key normalised, reduction is `HEADROOM_DB * (1 - 1/ratio)`, so the
 * ratio for a wanted reduction is the inverse of that. Past the headroom the
 * ratio is held at 20, the most the filter usefully takes.
 */
export function duckRatio(duck: number): string {
  const reductionDb = -20 * Math.log10(Math.min(1, Math.max(0.001, duck)))
  if (reductionDb <= 0) return '1.00'
  const ratio = 1 / (1 - Math.min(0.95, reductionDb / HEADROOM_DB))
  return Math.min(20, Math.max(1, ratio)).toFixed(2)
}

/** One cue as the graph needs it: where its inputs are, and when it plays. */
export type GraphBed = {
  input: number
  volume: number
  duck: number
  copies?: number
  overlap?: number
  /** Seconds from the start of the video. A bed over the whole video may leave these out. */
  from?: number
  to?: number
  fadeIn?: number
  fadeOut?: number
}

/** Whether a cue is simply the bed under everything, as music always was. */
const wholeVideo = (bed: GraphBed, total: number) =>
  (bed.from ?? 0) <= 0 && (bed.to ?? total) >= total && !bed.fadeIn && !bed.fadeOut

export function audioGraph(
  timeline: Timeline,
  music?: GraphBed | GraphBed[],
): { filter: string; inputs: string[] } {
  const voiced = timeline.scenes.filter((s) => s.clip)
  const inputs: string[] = voiced.map((s) => s.clip!.path)
  const parts = voiced.map((s, i) => {
    // A recording's dead air is cut here rather than from the file, so the take
    // stays whole on disk. asetpts restarts the timestamps, or adelay would
    // measure from where the trim began and put the clip back where it was.
    const t = s.clip!.trim
    const cut = t
      ? `atrim=start=${t.start.toFixed(3)}:end=${t.end.toFixed(3)},asetpts=N/SR/TB,`
      : ''
    // Levelled before the mix, so a recording and a synthetic line sit at the
    // same loudness and the bed ducks by the same amount under either.
    const g = s.clip!.gain
    const level = g ? `volume=${g.toFixed(1)}dB,` : ''
    return `[${i + 1}:a]${cut}${level}${FORMAT},adelay=${Math.round(s.start * 1000)}:all=1[v${i}]`
  })
  const voice = voiced.length
    ? `${voiced.map((_, i) => `[v${i}]`).join('')}amix=inputs=${voiced.length}:normalize=0`
    : ''

  // Sounds laid over the scenes. Their `at` is measured from the scene's own
  // start, so the scene's start is added here and nowhere else: a scene that
  // grows or moves takes its sounds with it.
  const hits = timeline.scenes.flatMap((s) =>
    (s.sounds ?? []).map((x) => ({
      file: x.file,
      volume: x.volume,
      pan: x.pan,
      start: s.start + x.at,
    })),
  )
  const files = [...new Set(hits.map((h) => h.file))]
  inputs.push(...files)

  const sfx: string[] = []
  const fxLabels: string[] = []
  files.forEach((file, f) => {
    const uses = hits.filter((h) => h.file === file)
    const input = voiced.length + 1 + f
    // One read, however many times the sound is used: asplit hands out copies of
    // the decoded stream rather than opening the file again for each hit.
    const taps = uses.map((_, u) => `[f${f}_${u}]`)
    if (uses.length > 1) sfx.push(`[${input}:a]asplit=${uses.length}${taps.join('')}`)
    uses.forEach((use, u) => {
      const label = `e${fxLabels.length}`
      const from = uses.length > 1 ? taps[u] : `[${input}:a]`
      const level = use.volume === 1 ? '' : `volume=${use.volume.toFixed(2)},`
      sfx.push(
        `${from}${FORMAT},${level}${placed(use.pan)}adelay=${Math.round(use.start * 1000)}:all=1[${label}]`,
      )
      fxLabels.push(`[${label}]`)
    })
  })

  /**
   * Lay the sounds over a finished chain, before the ceiling closes it off.
   *
   * They go in after the normaliser, so `volume` means the file's own level and
   * not a share of the programme's. Nothing guarantees that effects do not
   * overlap each other or the voice, which is exactly why the limiter in
   * `delivered` is no longer optional.
   */
  const out = (chain: string): string[] =>
    fxLabels.length === 0
      ? delivered(timeline.total, chain)
      : [
          ...sfx,
          ...delivered(
            timeline.total,
            `${chain}[prefx];[prefx]${fxLabels.join('')}` +
              `amix=inputs=${fxLabels.length + 1}:normalize=0:duration=longest`,
          ),
        ]

  const beds = !music ? [] : Array.isArray(music) ? music : [music]
  if (beds.length === 0) {
    // Nothing spoken and no bed: the picture used to carry an exactly silent
    // track, which is the worst case this tone exists for.
    if (!voice) return { filter: out(TONE(timeline.total)).join(';'), inputs }
    // The voice ends with the last clip, but the picture holds on after it.
    // Unpadded, the audio stream stops there, short of the video.
    return {
      filter: [...parts, ...out(`${voice},apad,${NORMALISE}`)].join(';'),
      inputs,
    }
  }
  const one = beds.length === 1 && wholeVideo(beds[0]!, timeline.total) ? beds[0] : undefined
  if (one) {
    const src = bedSource({ input: one.input, copies: one.copies ?? 1, overlap: one.overlap ?? 2 })
    if (!voice) {
      // Nothing to balance the bed against: `volume` is the level the author
      // asked for, so it goes after the normaliser rather than under it.
      return {
        filter: [
          ...src.parts,
          ...out(
            `${src.label}${FORMAT},atrim=0:${timeline.total},${NORMALISE},` +
              `volume=${one.volume},${fades(timeline.total)}`,
          ),
        ].join(';'),
        inputs,
      }
    }
    // With voice, `volume` is a balance against it, so it belongs before the
    // mix. atrim bounds the looped bed inside the graph, rather than leaving
    // it to the output `-t` alone, so the fade-out has a known end to sit
    // against.
    const bed = `${src.label}volume=${one.volume},${FORMAT},atrim=0:${timeline.total}`
    const ratio = duckRatio(one.duck)
    return {
      filter: [
        ...parts,
        ...src.parts,
        `${voice}[vo]`,
        `[vo]asplit=2[vmix][vkey]`,
        // sidechaincompress ends when its shortest input ends, and the key is the
        // voice: unpadded, the bed would die at the last spoken word.
        // The key is normalised before it drives anything. Un-normalised, the
        // reduction follows the clip's own level rather than `duck`: measured, a
        // key at -25 dBFS gave 5.6 dB of ducking where one at -44 dBFS gave 0.5 dB,
        // in the same project. The key is never heard, so loudnorm's artefacts
        // here cost nothing and only its level accuracy matters.
        `[vkey]apad,${NORMALISE}[vkeyed]`,
        `${bed}[bed]`,
        `[bed][vkeyed]sidechaincompress=threshold=${THRESHOLD}:ratio=${ratio}:attack=20:release=${RELEASE}[ducked]`,
        ...out(
          `[vmix][ducked]amix=inputs=2:normalize=0:duration=longest,` +
            `${NORMALISE},${fades(timeline.total)}`,
        ),
      ].join(';'),
      inputs,
    }
  }

  // Several cues, or one that does not cover the whole video. Each is built on
  // its own — its own copies, its own level, its own fades, delayed to where it
  // starts — and they are mixed together before anything else hears them.
  const cueParts: string[] = []
  const cueLabels: string[] = []
  beds.forEach((bed, i) => {
    const from = bed.from ?? 0
    const to = bed.to ?? timeline.total
    const span = Math.max(0, to - from)
    const src = bedSource(
      { input: bed.input, copies: bed.copies ?? 1, overlap: bed.overlap ?? 2 },
      `m${i}`,
    )
    cueParts.push(...src.parts)
    const fadeIn = bed.fadeIn ? `afade=t=in:st=0:d=${bed.fadeIn.toFixed(3)},` : ''
    const outAt = Math.max(0, span - (bed.fadeOut ?? 0))
    const fadeOut = bed.fadeOut
      ? `afade=t=out:st=${outAt.toFixed(3)}:d=${bed.fadeOut.toFixed(3)},`
      : ''
    // asetpts after the trim, or adelay would measure from where the cut began
    // and put the cue back at the start of the video.
    cueParts.push(
      `${src.label}volume=${bed.volume},${FORMAT},atrim=0:${span.toFixed(3)},asetpts=N/SR/TB,` +
        `${fadeIn}${fadeOut}adelay=${Math.round(from * 1000)}:all=1[cue${i}]`,
    )
    cueLabels.push(`[cue${i}]`)
  })
  // Ducked as one bed rather than one cue at a time: a single key, a single
  // compressor, and two cues that overlap duck together instead of each
  // ducking what the other just ducked.
  const deepest = Math.min(...beds.map((b) => b.duck))
  const mixed =
    cueLabels.length > 1
      ? `${cueLabels.join('')}amix=inputs=${cueLabels.length}:normalize=0:duration=longest[beds]`
      : `${cueLabels[0]}anull[beds]`
  if (!voice) {
    return {
      filter: [
        ...cueParts,
        mixed,
        ...out(`[beds]${FORMAT},${NORMALISE},${fades(timeline.total)}`),
      ].join(';'),
      inputs,
    }
  }
  return {
    filter: [
      ...parts,
      ...cueParts,
      mixed,
      `${voice}[vo]`,
      `[vo]asplit=2[vmix][vkey]`,
      `[vkey]apad,${NORMALISE}[vkeyed]`,
      `[beds][vkeyed]sidechaincompress=threshold=${THRESHOLD}:ratio=${duckRatio(deepest)}:attack=20:release=${RELEASE}[ducked]`,
      ...out(
        `[vmix][ducked]amix=inputs=2:normalize=0:duration=longest,` +
          `${NORMALISE},${fades(timeline.total)}`,
      ),
    ].join(';'),
    inputs,
  }
}
