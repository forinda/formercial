// What a project's own code may reach.
//
// A trusted project's custom scenes and plugins are compiled with new Function
// and run with the page's privileges, so the trust gate decides *whether* they
// run; this decides what they can reach once they do. #158 asks for
// modelMayLoad-style same-origin checks on anything a plugin fetches, and a
// plugin calls fetch itself: there is no call site to wrap, and shadowing a
// parameter named fetch does nothing while the code can still read globalThis.
// The browser's own policy is the one control that holds.
//
// It goes on every page the app serves, not only /p/<slug>. This app is an
// Inertia SPA: opening a project from the projects list replaces the page's
// contents without a new document, so the policy in force stays the one that
// came with whatever document was loaded first. A policy on the project pages
// alone covered a direct load and missed the way a project is normally opened.
// Measured, not assumed — clicking through from "/" left the probe below
// unblocked. Every document can become the editor, so every document carries it.
//
// What this stops: fetch, XMLHttpRequest, WebSocket, EventSource and sendBeacon
// to anywhere but this app; loading script, images, fonts or media from another
// origin; and being framed, so the Trust button cannot be clickjacked.
//
// What it does not stop, said plainly rather than left to be assumed: a
// navigation. `location = 'https://example.test/?' + data` still leaves, since
// navigate-to is not a directive browsers implement. The trust gate is still
// the control that matters; this narrows what a trusted mistake can do, and is
// not a sandbox.
import type { IncomingMessage, ServerResponse } from 'node:http'

// 'unsafe-eval' is required, not an oversight: compiling a project's own blocks
// with new Function is how this app draws them. 'unsafe-inline' for style
// because a plugin ships its own CSS, and the app's styles are injected.
export const APP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  // File previews frame a blob: URL (FilePreview builds one with
  // createObjectURL for a PDF or an HTML file), and default-src would have
  // refused it. The files themselves are served with their own "sandbox"
  // policy, so framing one still gives it no origin of its own.
  "frame-src 'self' blob:",
  // Same-origin ws:// counts as 'self', so the Fun Club's rooms still connect.
  //
  // blob: is needed for model textures, not for convenience. GLTFLoader pulls
  // each image embedded in a .glb out into a blob: URL and hands it to
  // ImageBitmapLoader, which *fetches* it — and a blob: URL is not 'self'.
  // Without this every textured model loaded its geometry and then rendered
  // plain white, because each texture fetch was blocked. A blob: URL is minted
  // by this page and readable only here, so it carries nothing out.
  "connect-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

export function projectPageCsp() {
  return (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => {
    // Every response, with no path list to drift out of step with the routes.
    // A handler that serves someone else's bytes sets its own, stricter
    // "sandbox" policy on its Response, and that replaces this one — asserted
    // by tools.test.ts, which checks for "sandbox" on a file route.
    res.setHeader('content-security-policy', APP_POLICY)
    next()
  }
}
