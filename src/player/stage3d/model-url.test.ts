import { describe, expect, test } from 'vitest'
import { parseProject } from '@/core/project/project'
import { modelMayLoad } from './model-url'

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
