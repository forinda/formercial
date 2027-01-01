import { describe, expect, test } from 'vitest'
import { SFX_VOLUME, type SfxName, hasSfx, sfxNames, sfxPath, sfxWav } from './sfx'

/** The samples back out of a WAV this module wrote. */
function samples(bytes: Uint8Array): number[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const out: number[] = []
  for (let i = 44; i + 1 < bytes.length; i += 2) out.push(view.getInt16(i, true) / 32768)
  return out
}

const ascii = (bytes: Uint8Array, at: number, n: number) =>
  String.fromCharCode(...bytes.slice(at, at + n))

/** Centre of spectral mass, by a plain DFT over the first 2048 samples. */
function centroid(x: number[]): number {
  // Averaged over every block of the segment, not just its first. One 2048
  // sample window is 43 ms, which for flip lands before its landing hit and
  // reports the sweep it is meant to be measuring the end of.
  const N = 2048
  let num = 0
  let den = 0
  for (let off = 0; off + N <= x.length; off += N) {
    for (let k = 1; k < N / 2; k++) {
      let re = 0
      let im = 0
      for (let i = 0; i < N; i++) {
        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)
        re += x[off + i] * w * Math.cos((-2 * Math.PI * k * i) / N)
        im += x[off + i] * w * Math.sin((-2 * Math.PI * k * i) / N)
      }
      const m = Math.hypot(re, im)
      num += (m * k * 48000) / N
      den += m
    }
  }
  return den ? num / den : 0
}

describe('the default transition sounds', () => {
  test('there is one for each transition this build ships', () => {
    // If a release adds a transition, this is the test that says it has no
    // sound yet — which is a decision to take, not a thing to discover later.
    expect(sfxNames().sort()).toEqual(
      ['blinds', 'cut', 'fade', 'flip', 'iris', 'slide', 'wipe', 'zoom'].sort(),
    )
    for (const name of sfxNames()) expect(SFX_VOLUME[name]).toBeGreaterThan(0)
  })

  test('each is a mono 48 kHz WAV that a player can open', () => {
    for (const name of sfxNames()) {
      const b = sfxWav(name)
      const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
      expect(ascii(b, 0, 4), name).toBe('RIFF')
      expect(ascii(b, 8, 4), name).toBe('WAVE')
      expect(view.getUint16(22, true), name).toBe(1) // channels
      expect(view.getUint32(24, true), name).toBe(48000) // sample rate
      expect(view.getUint16(34, true), name).toBe(16) // bits
      // The header's own length field has to match the bytes that follow it,
      // or ffmpeg reads past the end of the sound.
      expect(view.getUint32(40, true), name).toBe(b.length - 44)
    }
  })

  test('the same sound twice is the same bytes', () => {
    // A frame is a pure function of its time, and so is a second of audio: two
    // renders of one project must not differ because a whoosh was re-rolled.
    for (const name of sfxNames())
      expect(Array.from(sfxWav(name))).toEqual(Array.from(sfxWav(name)))
  })

  test('none of them is silent, and none of them clips', () => {
    for (const name of sfxNames()) {
      const x = samples(sfxWav(name))
      const peak = Math.max(...x.map(Math.abs))
      expect(peak, name).toBeGreaterThan(0.2)
      expect(peak, name).toBeLessThan(1)
    }
  })

  test('each begins and ends at silence, so a cut adds no click of its own', () => {
    for (const name of sfxNames()) {
      const x = samples(sfxWav(name))
      expect(Math.abs(x[0]), name).toBeLessThan(0.01)
      expect(Math.abs(x[x.length - 1]), name).toBeLessThan(0.01)
    }
  })

  test('the ones that follow a moving picture actually sweep', () => {
    // The point of the filter slide. A band-pass held at one frequency is a
    // hiss, and a hiss on every cut is worse than no sound at all, so this
    // measures that the sound really does travel.
    const moves = (name: SfxName) => {
      const x = samples(sfxWav(name))
      const third = Math.floor(x.length / 3)
      return { from: centroid(x.slice(0, third)), to: centroid(x.slice(-third)) }
    }
    for (const name of ['slide', 'wipe', 'zoom'] as SfxName[]) {
      const { from, to } = moves(name)
      expect(to / from, name).toBeGreaterThan(1.5)
    }
    // flip turns and then lands on a low hit, so it travels the other way.
    const flip = moves('flip')
    expect(flip.to).toBeLessThan(flip.from)
  })

  test('fade is the gentlest of them, because a fade that announces itself is not one', () => {
    // Peak, not rms: blinds measures quieter by rms because it is six short
    // ticks with silence between them, which is a different kind of restraint
    // and not the one being claimed here.
    const peak = (name: SfxName) => Math.max(...samples(sfxWav(name)).map(Math.abs))
    for (const name of sfxNames())
      if (name !== 'fade') expect(peak('fade')).toBeLessThan(peak(name))
    expect(SFX_VOLUME.fade).toBe(Math.min(...sfxNames().map((n) => SFX_VOLUME[n])))
  })

  test('they are punctuation, so none outstays a transition', () => {
    // The longest transition a build ships is flip at 0.7s. A sound longer than
    // its own cut would still be playing over the next scene's first words.
    for (const name of sfxNames()) {
      const seconds = (sfxWav(name).length - 44) / 2 / 48000
      expect(seconds, name).toBeLessThanOrEqual(0.7)
      expect(seconds, name).toBeGreaterThan(0.1)
    }
  })

  test('a name is checked, not assumed', () => {
    expect(hasSfx('slide')).toBe(true)
    expect(hasSfx('myorg/luma-wipe')).toBe(false)
    expect(hasSfx('__proto__')).toBe(false)
  })

  test('the path is one no project could have written', () => {
    // A project's sounds must match `^media/...`, so staying out of media/ is
    // what makes it impossible for a generated file to land on an authored one.
    for (const name of sfxNames()) {
      expect(sfxPath(name)).toMatch(/^\.sfx\/[a-z]+\.wav$/)
      expect(sfxPath(name).startsWith('media/')).toBe(false)
    }
  })
})
