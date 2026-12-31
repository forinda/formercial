// What a render driver opens: the player alone, filling the viewport, with
// window.formercial for the driver to step it frame by frame.
import { useEffect, useRef } from 'react'
import { THEME_WEIGHTS, type Format, type Project } from '@/core/project/project'
import { resolveTimeline, type Clip } from '@/core/project/timeline'
import { createPlayer, sceneNeeds } from '@/player/player'
import { fileUrl } from '@/client/editor/useProject'

declare global {
  interface Window {
    formercial?: { ready: Promise<void>; frame(t: number): void; errors(): Record<string, string> }
  }
}

export default function Render(props: {
  slug: string
  project: Project
  clips: Record<string, Clip>
  format: Format
  trusted: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const timeline = resolveTimeline(props.project, props.clips, sceneNeeds, props.format)
    const player = createPlayer(host.current!, props.project, timeline, props.format, {
      trusted: props.trusted,
      fileUrl: (path) => fileUrl(props.slug, path),
    })
    window.formercial = {
      // Every face the theme uses, loaded before the first frame is taken.
      //
      // Two things used to be wrong here, with one root. The list was 400, 700
      // and 800 while the player's CSS also uses 500 and 600, so a weight that
      // was never awaited could arrive after frame 0. And frame(0) ran above
      // this, before document.fonts.load had even been asked for: fitOnce and
      // fitScene gate on status === 'loading', which reads 'loaded' while
      // nothing has been requested, so the gate stood open at exactly the wrong
      // moment. It came out right only because measuring clientWidth forces the
      // layout that starts the fetch — correct by accident and by ordering.
      // THEME_WEIGHTS is the one list the fonts are fetched against.
      ready: Promise.all(
        Object.values({
          d: props.project.theme.fonts.display,
          b: props.project.theme.fonts.body,
          m: props.project.theme.fonts.mono,
        }).flatMap((family) =>
          THEME_WEIGHTS.map((w) => document.fonts.load(`${w} 32px "${family}"`)),
        ),
      )
        .then(() => document.fonts.ready)
        .then(() => player.loaded())
        // The first frame is drawn here, with every face present, rather than
        // before any of them were asked for.
        .then(() => player.frame(0)),
      frame: (t) => player.frame(t),
      errors: () => ({
        // A locked scene would render as a placeholder: fail the render instead.
        ...Object.fromEntries(player.locked.map((id) => [id, "custom scene isn't trusted"])),
        ...Object.fromEntries([...player.errors].map(([id, e]) => [id, e.message])),
      }),
    }
    return () => {
      delete window.formercial
      player.destroy()
    }
  }, [props.project, props.clips, props.format, props.trusted])
  return <div ref={host} style={{ width: '100vw', height: '100vh', overflow: 'hidden' }} />
}
