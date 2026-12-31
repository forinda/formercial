// The post-processing chain, in its own module so that 3D scenes without one do
// not carry it: SMAA alone is 120 kB of embedded lookup textures, and most
// scenes never ask for any of this.
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { FilmPass } from 'three/addons/postprocessing/FilmPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js'
import type { Stage3d } from './timeline'

type Post = NonNullable<Stage3d['world']['post']>

/**
 * The post-processing chain a scene asked for, or nothing.
 *
 * Built per mounted stage, because its render targets are this scene's size and
 * this scene's business. The shared renderer keeps none of it: every setting it
 * holds is still re-set per frame in the draw below.
 *
 * Order is the usual one — the scene, then what reads depth (bokeh needs the
 * depth buffer the RenderPass just wrote), then what only reads colour, then
 * OutputPass for tone mapping and colour space, and SMAA last because it works
 * on the finished picture. MSAA is gone the moment a composer exists: the scene
 * is drawn into a render target instead of the browser's multisampled backing
 * store, which is why the chain has to end in an antialiasing pass at all.
 */
export function postChain(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  post: Post,
  width: number,
  height: number,
) {
  const composer = new EffectComposer(gl)
  composer.setSize(width, height)
  composer.addPass(new RenderPass(scene, camera))
  const bokeh =
    post.depth > 0 ? new BokehPass(scene, camera, { focus: 1, aperture: 0, maxblur: 0 }) : undefined
  if (bokeh) composer.addPass(bokeh)
  if (post.bloom > 0)
    composer.addPass(
      new UnrealBloomPass(new THREE.Vector2(width, height), post.bloom, 0.4, post.bloomFrom),
    )
  // Grain is the one pass with a clock of its own: FilmPass adds the delta it is
  // given to a time uniform, which is state. It is handed 0 and the uniform is
  // written from the scene's own time instead, so the same moment grains the
  // same way however the frames were ordered.
  const film = post.grain > 0 ? new FilmPass(post.grain) : undefined
  if (film) composer.addPass(film)
  composer.addPass(new OutputPass())
  composer.addPass(new SMAAPass())
  return { composer, bokeh, film }
}
