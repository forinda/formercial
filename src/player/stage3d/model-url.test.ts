import { describe, expect, test } from 'vitest'
import { parseProject } from '@/core/project/project'
import { isDecoderUrl, modelMayLoad } from './model-url'

const page = 'http://127.0.0.1:3000/render/demo'
const model = '/api/v1/projects/demo/file?path=media%2Fcar.glb'
const may = (url: string) => modelMayLoad(url, model, page)

describe('what a model may load', () => {
  test('its own file', () => {
    expect(may(model)).toBe(true)
    expect(may(`http://127.0.0.1:3000${model}`)).toBe(true)
  })

  test('data embedded in the file', () => {
    expect(may('data:application/octet-stream;base64,AAAA')).toBe(true)
    expect(may('blob:http://127.0.0.1:3000/1234')).toBe(true)
  })

  test('nothing on another machine', () => {
    expect(may('https://evil.example/track.png')).toBe(false)
    expect(may('http://169.254.169.254/latest/meta-data/')).toBe(false)
    expect(may('//evil.example/x.bin')).toBe(false)
    expect(may('http://127.0.0.1:9876/x')).toBe(false)
  })

  test('nothing else in the app, or in another project', () => {
    expect(may('/api/v1/projects')).toBe(false)
    expect(may('/api/v1/projects/demo/file?path=project.json')).toBe(false)
    expect(may('/api/v1/projects/demo/file?path=media%2Fother.bin')).toBe(false)
    expect(may('/api/v1/projects/other/file?path=media%2Fcar.glb')).toBe(false)
    expect(may('/api/v1/projects/demo/x.bin')).toBe(false)
  })

  test('nothing that is not a web address', () => {
    expect(may('file:///etc/passwd')).toBe(false)
    expect(may('http://[bad')).toBe(false)
  })
})

describe('what a model path may be', () => {
  const modelAt = (path: string) =>
    parseProject({
      version: 1,
      name: 'x',
      formats: ['16:9'],
      voice: { tts: 'en-US-AvaNeural', rate: '+0%' },
      theme: {
        colors: {
          bg: '#000',
          panel: '#000',
          line: '#000',
          fg: '#fff',
          muted: '#fff',
          accent: '#fff',
          good: '#fff',
          bad: '#fff',
        },
        fonts: { display: 'A', body: 'B', mono: 'C' },
      },
      scenes: [
        {
          id: 's',
          kind: 'blocks',
          caption: '',
          blocks: [
            {
              type: 'stage3d',
              actors: [{ kind: 'model', id: 'm', path, position: [0, 0, 0] }],
              timeline: [],
            },
          ],
        },
      ],
    })

  test('a .glb is fine', () => {
    expect(() => modelAt('media/robot.glb')).not.toThrow()
  })

  test('a .gltf is refused, and told why rather than left to guess', () => {
    // It keeps its data and textures in files beside it, and a model loads with
    // sibling fetches forbidden: one can never work here however valid it is.
    expect(() => modelAt('media/robot.gltf')).toThrow(/self-contained \.glb/)
  })
})

describe('the decoders a compressed model needs', () => {
  test('the five files, from this app', () => {
    for (const file of [
      '/three/draco/draco_decoder.js',
      '/three/draco/draco_decoder.wasm',
      '/three/draco/draco_wasm_wrapper.js',
      '/three/basis/basis_transcoder.js',
      '/three/basis/basis_transcoder.wasm',
    ]) {
      expect(isDecoderUrl(file, page), file).toBe(true)
      expect(isDecoderUrl(`http://127.0.0.1:3000${file}`, page), file).toBe(true)
    }
  })

  test('and nothing else under that path, or from anywhere else', () => {
    // A prefix match would hand the model back the thing the guard exists to
    // stop: a name it chose, fetched by the app.
    expect(isDecoderUrl('/three/draco/anything.wasm', page)).toBe(false)
    expect(isDecoderUrl('/three/../api/v1/projects', page)).toBe(false)
    expect(isDecoderUrl('https://evil.example/three/draco/draco_decoder.js', page)).toBe(false)
    expect(isDecoderUrl('/api/v1/three/draco/draco_decoder.js', page)).toBe(false)
  })
})
