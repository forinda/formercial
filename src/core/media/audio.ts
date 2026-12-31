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

export function audioGraph(
  timeline: Timeline,
  music?: { input: number; volume: number; duck: number },
): { filter: string; inputs: string[] } {
  const voiced = timeline.scenes.filter((s) => s.clip)
  const inputs = voiced.map((s) => s.clip!.path)
  const parts = voiced.map(
    (s, i) => `[${i + 1}:a]${FORMAT},adelay=${Math.round(s.start * 1000)}:all=1[v${i}]`,
  )
  const voice = voiced.length
    ? `${voiced.map((_, i) => `[v${i}]`).join('')}amix=inputs=${voiced.length}:normalize=0`
    : ''

  if (!music) {
    if (!voice) return { filter: '', inputs }
    // The voice ends with the last clip, but the picture holds on after it.
    // Unpadded, the audio stream stops there, short of the video.
    return {
      filter: [...parts, `${voice},apad,${NORMALISE},${CEILING}[aout]`].join(';'),
      inputs,
    }
  }
  if (!voice) {
    // Nothing to balance the bed against: `volume` is the level the author
    // asked for, so it goes after the normaliser rather than under it.
    return {
      filter: `[${music.input}:a]${FORMAT},${NORMALISE},volume=${music.volume},${CEILING}[aout]`,
      inputs,
    }
  }
  // With voice, `volume` is a balance against it, so it belongs before the mix.
  const bed = `[${music.input}:a]volume=${music.volume},${FORMAT}`
  // While the voice is louder than the threshold, the music is pressed down by
  // about `duck` (ratio ≈ 1/duck); it comes back over `release` ms.
  const ratio = Math.min(20, Math.max(1, 1 / Math.max(music.duck, 0.05))).toFixed(2)
  return {
    filter: [
      ...parts,
      `${voice}[vo]`,
      `[vo]asplit=2[vmix][vkey]`,
      // sidechaincompress ends when its shortest input ends, and the key is the
      // voice: unpadded, the bed would die at the last spoken word.
      `[vkey]apad[vkeyed]`,
      `${bed}[bed]`,
      `[bed][vkeyed]sidechaincompress=threshold=0.03:ratio=${ratio}:attack=20:release=300[ducked]`,
      `[vmix][ducked]amix=inputs=2:normalize=0:duration=longest,${NORMALISE},${CEILING}[aout]`,
    ].join(';'),
    inputs,
  }
}
