// An SVG from the project, given thickness and put in the scene.
//
// The flat text layer already draws a logo well when it belongs on the screen.
// This is for when it has to be in the set: lit by the same lights, turning
// with the camera, catching a reflection off its own bevel.
import * as THREE from 'three'
import { SVGLoader, type SVGResult } from 'three/addons/loaders/SVGLoader.js'
import { LOGO_EXTRUDE, LOGO_LIMITS } from '@/core/project/project'

export interface LogoSpec {
  height: number
  depth: number
  bevel: number
  original: boolean
}

/**
 * Why an SVG with live text in it is refused rather than drawn wrong.
 *
 * SVGLoader reads shapes, not `<text>`: a logo whose wordmark is still text
 * loads as the shapes around the words and nothing else, which looks like a
 * logo with a hole in it rather than like an error. The way out is the same in
 * every drawing program — convert the text to outlines — so the message says
 * that instead of naming the loader.
 */
export const textProblem = (svg: string): string | undefined =>
  /<text[\s>]/i.test(svg)
    ? 'this logo still has live text in it, which loads as a gap. Convert the text to outlines ' +
      '(Inkscape: Path > Object to Path; Illustrator: Type > Create Outlines) and save it again.'
    : undefined

/**
 * What a logo may cost, and why a logo needs a limit at all.
 *
 * The scene budget in project.ts charges a logo a fixed 20,000 because it
 * cannot see inside the file; the file decides the real cost. A map traced
 * from OpenStreetMap, or a drawing someone sent, is tens of thousands of
 * curves, and extruding it with bevels is that many times a few hundred
 * vertices — enough to lock up the browser of whoever opened the project.
 * These caps make the charge honest: past them the scene says no and names
 * what is too big, which is a far better afternoon than a frozen tab.
 */
export const LIMITS = LOGO_LIMITS
/** How finely a curve is cut, both when counting the cost and when extruding. */
export const CURVE_SEGMENTS = LOGO_EXTRUDE.curveSegments

/** The file is too big to be a logo, or is not a logo at all. */
export function sizeProblem(svg: string): string | undefined {
  if (svg.length > LIMITS.bytes)
    return `this logo is ${Math.round(svg.length / 1000)} kB of drawing. A logo for a scene is a few shapes; this is closer to a map, and extruding it would lock up the page. Simplify it first.`
  // An entity can be defined in terms of other entities, so a few lines of
  // declarations can expand into gigabytes on the way into the parser. A logo
  // has no use for either, and neither does the loader.
  if (/<!DOCTYPE|<!ENTITY/i.test(svg))
    return 'this logo has a DOCTYPE or entity declarations in it, which an SVG for a scene does not need. Save it as a plain SVG (Inkscape: Save As > Plain SVG) and try again.'

  // Asked of the parsed document rather than of the text, because the text can
  // say `<use` in a comment and can spell the element `<svg:use>`; the loader
  // reads the document, so the check has to read the same thing it will.
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml')
  if (document.getElementsByTagName('parsererror').length > 0)
    return 'this file is not valid SVG. Open it in a drawing program and save it again.'
  // <use> repeats a shape by reference, and a <use> whose target contains it
  // repeats for ever. SVGLoader follows them, so the cycle would be the
  // loader's own stack rather than anything we could catch.
  if (elementNamed(document, 'use'))
    return 'this logo uses <use> to repeat shapes, which can refer to itself in a loop. Flatten it (Inkscape: Edit > Clone > Unlink Clone, then Path > Object to Path) and save it again.'
  return undefined
}

/** Whether any element in the document has this local name, namespace aside. */
function elementNamed(document: Document, name: string): boolean {
  for (const element of document.getElementsByTagName('*'))
    if (element.localName.toLowerCase() === name) return true
  return false
}

/**
 * The drawing is more than the budget said a logo would be, measured on the
 * loader's own paths before any shape is made from them.
 *
 * Before, and not after: `SVGLoader.createShapes` is where the work starts, so
 * a file with a hundred thousand subpaths in it has to be turned away while it
 * is still a list of curves.
 */
export function tooManyPaths(parsed: SVGResult): string | undefined {
  const subPaths = parsed.paths.reduce((n, path) => n + path.subPaths.length, 0)
  if (subPaths > LIMITS.shapes)
    return `this logo has ${subPaths} separate paths, past the ${LIMITS.shapes} a scene allows. It is artwork rather than a logo; simplify it or use it as a picture instead.`
  let curves = 0
  for (const path of parsed.paths)
    for (const sub of path.subPaths) {
      curves += sub.curves.length
      if (curves * CURVE_SEGMENTS > LIMITS.points)
        return `this logo has more detail than a scene can extrude (past ${LIMITS.points} points). Simplify the paths — most of that detail disappears at the size a logo is seen anyway.`
    }
  return undefined
}

/** The drawing is more than the budget said a logo would be. */
export function tooMuch(shapes: { shape: THREE.Shape }[]): string | undefined {
  if (shapes.length > LIMITS.shapes)
    return `this logo has ${shapes.length} separate shapes, past the ${LIMITS.shapes} a scene allows. It is artwork rather than a logo; simplify it or use it as a picture instead.`
  let points = 0
  for (const { shape } of shapes) {
    // Sampled at the resolution the extruder will use, so the count is the
    // one that decides the vertices rather than a cheaper guess.
    points += shape.getPoints(CURVE_SEGMENTS).length
    for (const hole of shape.holes) points += hole.getPoints(CURVE_SEGMENTS).length
    // Counted as it goes, so a file that is far over stops early rather than
    // walking every curve in it first.
    if (points > LIMITS.points)
      return `this logo has more detail than a scene can extrude (past ${LIMITS.points} points). Simplify the paths — most of that detail disappears at the size a logo is seen anyway.`
  }
  return undefined
}

/** The shapes in the file, with the fill colour each came with. */
export function shapesOf(parsed: SVGResult): { shape: THREE.Shape; color: THREE.Color }[] {
  const out: { shape: THREE.Shape; color: THREE.Color }[] = []
  for (const path of parsed.paths) {
    const style = path.userData?.style as { fill?: string; fillOpacity?: number } | undefined
    // A path with no fill is a stroke-only outline; SVGLoader gives it no
    // shapes to extrude, and asking for them yields an empty list, not a
    // crash. Nothing to skip explicitly.
    const color = new THREE.Color().setStyle(
      style?.fill && style.fill !== 'none' ? style.fill : '#ffffff',
    )
    for (const shape of SVGLoader.createShapes(path)) {
      out.push({ shape, color })
      // Stopped here rather than counted afterwards: past the cap the file is
      // being refused anyway, and the rest of it is work for nothing.
      if (out.length > LIMITS.shapes) return out
    }
  }
  return out
}

/**
 * How to place artwork measured in the file's own units so that it stands
 * `height` tall, centred on x, with its foot on the ground.
 *
 * SVG counts y down the page and three counts it up, so the y scale is
 * negative and the offset is worked out in the flipped frame: after scaling,
 * the box's lowest drawn point is `-scale * box.max.y`, and lifting by
 * `scale * box.max.y` puts it on zero. SVGs arrive 24 units tall as often as
 * 2400, which is why nothing here may assume a size.
 */
export function fit(box: THREE.Box3, height: number): { scale: number; offset: [number, number] } {
  const size = new THREE.Vector3()
  const centre = new THREE.Vector3()
  box.getSize(size)
  box.getCenter(centre)
  const scale = size.y > 1e-6 ? height / size.y : 1
  return { scale, offset: [-scale * centre.x, scale * box.max.y] }
}

export function buildLogo(
  svg: string,
  a: LogoSpec,
  material: THREE.Material,
): { root: THREE.Object3D } {
  // Before the loader sees it, not after: the point is to refuse the work, and
  // a file that is too big is too big to parse as well as to extrude.
  const refuse = sizeProblem(svg) ?? textProblem(svg)
  if (refuse) throw new Error(refuse)
  const parsed = new SVGLoader().parse(svg)
  // Twice over, and deliberately: the paths are checked before any shape is
  // built from them, and the shapes again afterwards, because one path can
  // hold a curve list far longer than its curve count suggests.
  const heavy = tooManyPaths(parsed)
  if (heavy) throw new Error(heavy)
  const shapes = shapesOf(parsed)
  const over = tooMuch(shapes)
  if (over) throw new Error(over)
  if (shapes.length === 0)
    throw new Error(
      'this logo has no filled shapes to give thickness to. An outline-only drawing needs its ' +
        'strokes converted to paths first (Inkscape: Path > Stroke to Path).',
    )

  // Measured flat first, because the thickness and the bevel are fractions of
  // the finished height and the file's units are unknown until it is read.
  const flat = new THREE.Box3()
  for (const { shape } of shapes) {
    const probe = new THREE.ShapeGeometry(shape)
    probe.computeBoundingBox()
    flat.union(probe.boundingBox!)
    probe.dispose()
  }
  const { scale, offset } = fit(flat, a.height)
  const thickness = Math.max(1e-4, a.height * a.depth) / scale
  const bevel = thickness * a.bevel

  const group = new THREE.Group()
  for (const { shape, color } of shapes) {
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: a.bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: LOGO_EXTRUDE.bevelSegments,
      steps: LOGO_EXTRUDE.steps,
      curveSegments: CURVE_SEGMENTS,
    })
    const mesh = new THREE.Mesh(geometry, a.original ? material.clone() : material)
    if (a.original && 'color' in mesh.material)
      (mesh.material as THREE.MeshStandardMaterial).color = color
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  group.scale.set(scale, -scale, scale)
  group.position.set(offset[0], offset[1], 0)
  const root = new THREE.Group()
  root.add(group)
  return { root }
}
