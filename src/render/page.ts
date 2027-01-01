// What a render driver opens: the player alone, filling the viewport, with
// window.formercial for the driver to step it frame by frame.
//
// Vanilla, and deliberately: this ran as a React component, which meant a
// headless render booted Inertia, React, SQLite and every unrelated module to
// serve one page with one ref and one effect in it.
import { THEME_WEIGHTS } from '@/core/project/project'
import { resolveTimeline } from '@/core/project/timeline'
import { createPlayer, sceneNeeds } from '@/player/player'
import { DATA_ID, type RenderPageData } from './html'

declare global {
  interface Window {
    formercial?: { ready: Promise<void>; frame(t: number): void; errors(): Record<string, string> }
  }
}

const data = JSON.parse(document.getElementById(DATA_ID)!.textContent!) as RenderPageData
const host = document.getElementById('stage')!
const timeline = resolveTimeline(data.project, data.clips, sceneNeeds, data.format)
const player = createPlayer(host, data.project, timeline, data.format, {
  trusted: data.trusted,
  fileUrl: (path) => `${data.files}?path=${encodeURIComponent(path)}`,
})

window.formercial = {
  // Every face the theme uses, loaded before the first frame is taken.
  //
  // Two things used to be wrong here, with one root. The list was 400, 700 and
  // 800 while the player's CSS also uses 500 and 600, so a weight that was never
  // awaited could arrive after frame 0. And frame(0) ran above this, before
  // document.fonts.load had even been asked for: fitOnce and fitScene gate on
  // status === 'loading', which reads 'loaded' while nothing has been requested,
  // so the gate stood open at exactly the wrong moment. It came out right only
  // because measuring clientWidth forces the layout that starts the fetch —
  // correct by accident and by ordering. THEME_WEIGHTS is the one list the fonts
  // are fetched against.
  ready: Promise.all(
    Object.values({
      d: data.project.theme.fonts.display,
      b: data.project.theme.fonts.body,
      m: data.project.theme.fonts.mono,
    }).flatMap((family) => THEME_WEIGHTS.map((w) => document.fonts.load(`${w} 32px "${family}"`))),
  )
    .then(() => document.fonts.ready)
    .then(() => player.loaded())
    // The first frame is drawn here, with every face present, rather than before
    // any of them were asked for.
    .then(() => player.frame(0)),
  frame: (t) => player.frame(t),
  errors: () => ({
    // A locked scene would render as a placeholder: fail the render instead.
    ...Object.fromEntries(player.locked.map((id) => [id, "custom scene isn't trusted"])),
    ...Object.fromEntries([...player.errors].map(([id, e]) => [id, e.message])),
  }),
}
