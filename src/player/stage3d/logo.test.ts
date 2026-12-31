// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import * as THREE from 'three'
import { buildLogo, fit, shapesOf, textProblem, type LogoSpec } from './logo'
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'

const spec = (over: Partial<LogoSpec> = {}): LogoSpec => ({
  height: 2,
  depth: 0.12,
  bevel: 0.15,
  original: false,
  ...over,
})

const SQUARE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50">
  <path d="M10 10 H 90 V 40 H 10 Z" fill="#ff0000"/>
</svg>`
const TWO_SHAPES = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50">
  <path d="M0 0 H 40 V 40 H 0 Z" fill="#ff0000"/>
  <path d="M60 0 H 100 V 20 H 60 Z" fill="#0000ff"/>
</svg>`
const WITH_TEXT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50">
  <path d="M0 0 H 10 V 10 H 0 Z" fill="#000"/>
  <text x="20" y="30" font-size="12">Acme</text>
</svg>`

const material = () => new THREE.MeshStandardMaterial({ color: '#c8c8c8' })

describe('a logo file that cannot work', () => {
  test('live text is named for what it is, and how to fix it', () => {
    // It would load as the shapes around the words and nothing else: a logo
    // with a hole in it, which looks like a bad render rather than an error.
    const said = textProblem(WITH_TEXT)
    expect(said).toMatch(/live text/)
    expect(said).toMatch(/outlines/)
    expect(textProblem(SQUARE)).toBeUndefined()
  })

  test('and the build refuses it rather than drawing the gap', () => {
    expect(() => buildLogo(WITH_TEXT, spec(), material())).toThrow(/live text/)
  })

  test('a drawing with no filled shapes says so, and says what to do', () => {
    const strokeOnly = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">
      <path d="M0 0 L 10 10" stroke="#000" fill="none"/></svg>`
    expect(() => buildLogo(strokeOnly, spec(), material())).toThrow(/Stroke to Path/)
  })
})

describe('reading the artwork', () => {
  test('every filled path becomes a shape, with the colour it was drawn in', () => {
    const shapes = shapesOf(new SVGLoader().parse(TWO_SHAPES))
    expect(shapes).toHaveLength(2)
    expect(shapes[0]!.color.getHexString()).toBe('ff0000')
    expect(shapes[1]!.color.getHexString()).toBe('0000ff')
  })
})

describe('standing it up', () => {
  test('it is as tall as it was asked to be, whatever the file units', () => {
    const small = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(24, 24, 0))
    const large = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(2400, 2400, 0))
    expect(fit(small, 3).scale).toBeCloseTo(3 / 24, 10)
    expect(fit(large, 3).scale).toBeCloseTo(3 / 2400, 10)
  })

  test('centred on x, with its foot on the ground once y is flipped', () => {
    // SVG counts y down the page, so the lift is worked out in the flipped
    // frame: the lowest drawn point ends at zero, not the highest.
    const box = new THREE.Box3(new THREE.Vector3(10, 4, 0), new THREE.Vector3(30, 24, 0))
    const { scale, offset } = fit(box, 2)
    expect(offset[0]).toBeCloseTo(-scale * 20, 10)
    expect(offset[1]).toBeCloseTo(scale * 24, 10)
  })

  test('a file with no height at all does not divide by zero', () => {
    const flat = new THREE.Box3(new THREE.Vector3(0, 5, 0), new THREE.Vector3(10, 5, 0))
    expect(fit(flat, 2).scale).toBe(1)
  })
})

describe('what gets built', () => {
  const standing = (svg: string, over: Partial<LogoSpec> = {}) => {
    const { root } = buildLogo(svg, spec(over), material())
    const box = new THREE.Box3().setFromObject(root)
    return { root, box }
  }

  test('it stands on the ground at the height asked for', () => {
    const { box } = standing(SQUARE, { height: 3, bevel: 0 })
    expect(box.min.y).toBeCloseTo(0, 4)
    expect(box.max.y).toBeCloseTo(3, 4)
    // And centred across, so placing the actor places the logo.
    expect((box.min.x + box.max.x) / 2).toBeCloseTo(0, 4)
  })

  test('thickness is a fraction of the height, not of the file units', () => {
    const thin = standing(SQUARE, { depth: 0.05, bevel: 0 }).box
    const thick = standing(SQUARE, { depth: 0.5, bevel: 0 }).box
    expect(thin.max.z - thin.min.z).toBeCloseTo(2 * 0.05, 4)
    expect(thick.max.z - thick.min.z).toBeCloseTo(2 * 0.5, 4)
  })

  test('one mesh per shape, and one material unless the file keeps its colours', () => {
    const shared = buildLogo(TWO_SHAPES, spec(), material())
    const meshes = shared.root.children[0]!.children as THREE.Mesh[]
    expect(meshes).toHaveLength(2)
    expect(meshes[0]!.material).toBe(meshes[1]!.material)

    const own = buildLogo(TWO_SHAPES, spec({ original: true }), material())
    const kept = own.root.children[0]!.children as THREE.Mesh[]
    expect((kept[0]!.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('ff0000')
    expect((kept[1]!.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('0000ff')
  })

  test('the holes in a letter stay holes', () => {
    // A square with a square hole: if the winding were lost by flipping each
    // path instead of the group, the hole would fill in and nobody would see
    // it until a real logo was put on screen.
    const ring = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <path d="M10 10 H 90 V 90 H 10 Z M30 30 V 70 H 70 V 30 Z" fill="#000"/></svg>`
    const { root } = buildLogo(ring, spec({ bevel: 0 }), material())
    const mesh = root.children[0]!.children[0] as THREE.Mesh
    const ringArea = mesh.geometry.attributes.position!.count
    const solid = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <path d="M10 10 H 90 V 90 H 10 Z" fill="#000"/></svg>`
    const plain = buildLogo(solid, spec({ bevel: 0 }), material()).root.children[0]!
      .children[0] as THREE.Mesh
    expect(ringArea).toBeGreaterThan(plain.geometry.attributes.position!.count)
  })
})
