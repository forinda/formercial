// A canvas drawn once and handed to three as a texture: labels, signs, faces.
import * as THREE from 'three'

/**
 * Draw into a canvas of this size and take the result as a texture.
 *
 * sRGB because what a 2D context writes is sRGB; without saying so every label
 * comes out darker than the colour it was drawn in. Drawn once at build time —
 * nothing here may depend on the clock.
 */
export function textTexture(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  // No 2D context means no browser worth drawing into: happy-dom, where the
  // tests build these scenes to check what they are made of. The texture is
  // still handed back, blank, so a builder does not have to branch.
  const c = canvas.getContext('2d')
  if (c) draw(c)
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/**
 * A canvas that can be drawn again: a label whose words change with the clock.
 *
 * The same texture and the same canvas every frame, redrawn in place, because
 * a new texture per frame is a new upload to the GPU per frame. What is drawn
 * must still be a function of the time it is drawn for and nothing else.
 */
export function liveTexture(
  w: number,
  h: number,
): { texture: THREE.CanvasTexture; draw(paint: (c: CanvasRenderingContext2D) => void): void } {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return {
    texture,
    draw(paint) {
      if (!c) return
      c.clearRect(0, 0, w, h)
      paint(c)
      texture.needsUpdate = true
    },
  }
}
