// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import * as THREE from 'three'
import {
  buildLogo,
  fit,
  LIMITS,
  shapesOf,
  sizeProblem,
  textProblem,
  tooManyPaths,
  tooMuch,
  type LogoSpec,
} from './logo'
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'
import { actorCost, LOGO_EXTRUDE, parseProject, starterProject } from '@/core/project/project'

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

/** What one shape really costs the GPU, built the way the logo builder builds it. */
const extrudedPositions = (shape: THREE.Shape) =>
  new THREE.ExtrudeGeometry(shape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: LOGO_EXTRUDE.bevelSegments,
    steps: LOGO_EXTRUDE.steps,
    curveSegments: LOGO_EXTRUDE.curveSegments,
  }).attributes.position!.count

/** What the budget really charges for a logo, read from the schema's own cost. */
const logoCost = () => {
  const project = parseProject({
    ...starterProject('Logo cost'),
    scenes: [
      {
        id: 's',
        kind: 'blocks',
        caption: '',
        blocks: [{ type: 'stage3d', actors: [{ kind: 'logo', id: 'l', path: 'media/x.svg' }] }],
      },
    ],
  })
  const scene = project.scenes[0]!
  if (scene.kind !== 'blocks') throw new Error('not blocks')
  const block = scene.blocks[0]!
  if (block.type !== 'stage3d') throw new Error('not a stage3d block')
  return actorCost(block.actors[0]!)
}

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

describe('what a logo may cost', () => {
  // The scene budget charges a logo a fixed amount because it cannot see
  // inside the file. These are what make that charge honest: a project from
  // someone else should not be able to lock up the browser that opens it.
  test('a file far too big to be a logo is refused before it is parsed', () => {
    const huge = `<svg xmlns="http://www.w3.org/2000/svg">${' '.repeat(LIMITS.bytes)}</svg>`
    expect(sizeProblem(huge)).toMatch(/kB of drawing/)
    expect(() => buildLogo(huge, spec(), material())).toThrow(/lock up the page/)
  })

  test('<use> is refused, because a clone can refer to itself for ever', () => {
    const loop = `<svg xmlns="http://www.w3.org/2000/svg"><g id="a"><use href="#a"/></g></svg>`
    expect(sizeProblem(loop)).toMatch(/<use>/)
    expect(() => buildLogo(loop, spec(), material())).toThrow(/Unlink Clone/)
  })

  test('and is found however it is spelled, because the document is asked', () => {
    // A text search would miss the namespaced spelling and would fire on the
    // word in a comment; the loader reads the tree, so the check reads it too.
    const namespaced = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:s="http://www.w3.org/2000/svg">
      <s:use href="#a"/></svg>`
    expect(sizeProblem(namespaced)).toMatch(/<use>/)
    const innocent = `<svg xmlns="http://www.w3.org/2000/svg"><!-- no <use here --><path d="M0 0 H1 V1 Z" fill="#000"/></svg>`
    expect(sizeProblem(innocent)).toBeUndefined()
  })

  test('declared entities are refused: a few lines of them expand into gigabytes', () => {
    const bomb = `<!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;">]>
      <svg xmlns="http://www.w3.org/2000/svg"><path d="&b;" fill="#000"/></svg>`
    expect(sizeProblem(bomb)).toMatch(/DOCTYPE or entity/)
  })

  test('a file that is not SVG at all is named as that, not left to the loader', () => {
    expect(sizeProblem('<svg><path')).toMatch(/not valid SVG/)
  })

  test('too many paths are refused before a single shape is made from them', () => {
    // After createShapes is too late: that call is where the work starts.
    const many = `<svg xmlns="http://www.w3.org/2000/svg">${'<path d="M0 0 H1 V1 Z" fill="#000"/>'.repeat(LIMITS.shapes + 1)}</svg>`
    expect(tooManyPaths(new SVGLoader().parse(many))).toMatch(/separate paths/)
    expect(tooManyPaths(new SVGLoader().parse(TWO_SHAPES))).toBeUndefined()
  })

  test('too many shapes, or too much detail in them, is named rather than drawn', () => {
    const square = new THREE.Shape([
      new THREE.Vector2(0, 0),
      new THREE.Vector2(1, 0),
      new THREE.Vector2(1, 1),
    ])
    expect(tooMuch(Array.from({ length: 10 }, () => ({ shape: square })))).toBeUndefined()
    expect(tooMuch(Array.from({ length: LIMITS.shapes + 1 }, () => ({ shape: square })))).toMatch(
      /separate shapes/,
    )
    // And one shape can be as heavy as four hundred: a coastline traced into a
    // single path is one shape with tens of thousands of points in it.
    const traced = new THREE.Shape(
      Array.from({ length: LIMITS.points + 10 }, (_, i) => new THREE.Vector2(i, i % 7)),
    )
    expect(tooMuch([{ shape: traced }])).toMatch(/more detail than a scene can extrude/)
  })

  test('the budget charges at least what a logo at the limit really builds', () => {
    // The charge is worked out from the extruder's settings rather than
    // guessed. If either changes and this is not updated, a project could be
    // accepted and then lock the tab that opened it, which is the one thing
    // the budget exists to prevent.
    const points = 200
    const round = new THREE.Shape(
      Array.from(
        { length: points },
        (_, i) =>
          new THREE.Vector2(
            Math.cos((i / points) * Math.PI * 2),
            Math.sin((i / points) * Math.PI * 2),
          ),
      ),
    )
    const built = extrudedPositions(round)
    const charged = (points / LIMITS.points) * logoCost()
    expect(built).toBeLessThanOrEqual(charged)
  })

  test('an ordinary logo is nowhere near any of it', () => {
    expect(sizeProblem(TWO_SHAPES)).toBeUndefined()
    expect(tooMuch(shapesOf(new SVGLoader().parse(TWO_SHAPES)))).toBeUndefined()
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
