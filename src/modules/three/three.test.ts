// @vitest-environment node
import { errorHandler, expressRuntime } from '@forinda/kickjs'
import { createTestApp } from '@forinda/kickjs-testing'
import request from 'supertest'
import { describe, expect, test } from 'vitest'
import { ThreeModule } from './three.module'

const serve = async () => {
  const { app } = await createTestApp({
    runtime: expressRuntime(),
    modules: [ThreeModule()],
    onError: errorHandler(),
  })
  return request(app.handle.bind(app))
}

describe('the GLTF decoders', () => {
  test('it serves the two files DRACO fetches, as wasm and as script', async () => {
    const http = await serve()
    const wasm = await http
      .get('/api/v1/three/draco/draco_decoder.wasm')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => cb(null, Buffer.concat(chunks)))
      })
      .expect(200)
    expect(wasm.headers['content-type']).toContain('application/wasm')
    // The real decoder, not an empty or stub response.
    expect((wasm.body as Buffer).length).toBeGreaterThan(10_000)
    // wasm starts with its own magic: proof the bytes are the module and not an
    // error page with a 200 on it.
    expect([...(wasm.body as Buffer).subarray(0, 4)]).toEqual([0x00, 0x61, 0x73, 0x6d])
    const wrapper = await http.get('/api/v1/three/draco/draco_wasm_wrapper.js').expect(200)
    expect(wrapper.headers['content-type']).toContain('javascript')
  })

  test('it serves the KTX2 transcoder', async () => {
    const http = await serve()
    const js = await http.get('/api/v1/three/basis/basis_transcoder.js').expect(200)
    expect(js.headers['content-type']).toContain('javascript')
    await http.get('/api/v1/three/basis/basis_transcoder.wasm').expect(200)
  })

  test('it serves nothing else out of node_modules', async () => {
    const http = await serve()
    // An allowlist and not a path join: these read from the installed package,
    // so a name taken from the request would otherwise be a way to ask for
    // anything in there.
    await http.get('/api/v1/three/draco/package.json').expect(404)
    await http.get('/api/v1/three/libs/fflate.module.js').expect(404)
    await http.get('/api/v1/three/draco/..%2F..%2Fpackage.json').expect(404)
  })

  test('it says nothing about files it does not have', async () => {
    const http = await serve()
    const miss = await http.get('/api/v1/three/draco/nothing.wasm').expect(404)
    expect(miss.text).toBe('no such decoder')
  })
})
