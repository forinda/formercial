// A render page, open in a headless Chromium, drawing whatever moment it is
// asked for.
//
// Every frame is a pure function of its time, so a page can be asked for
// frame 105 without drawing the 104 before it. The renderer walks the frames
// in order; a preview asks for one. Both go through here, so neither can
// drift into drawing them differently.
import { launchChrome } from './cdp'

export type RenderPage = {
  /** Draw this moment and take it, with whatever the page says went wrong. */
  draw(seconds: number): Promise<{ png: Buffer; errors: Record<string, string> }>
  close(): void
}

/** How long to wait for the page to say it is ready before giving up. */
const READY_MS = 30000

export async function openRenderPage(opts: {
  chrome?: Parameters<typeof launchChrome>[0]
  url: string
  width: number
  height: number
}): Promise<RenderPage> {
  const page = await launchChrome(opts.chrome)
  try {
    await page.send('Page.enable')
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: opts.width,
      height: opts.height,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await page.send('Page.navigate', { url: opts.url })
    const evaluate = async <T>(expression: string): Promise<T> => {
      const r = await page.send<{
        result: { value: T }
        exceptionDetails?: { text: string; exception?: { description?: string } }
      }>('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      }
      return r.result.value
    }
    // The page may still be loading: wait for its contract to appear.
    await evaluate(`new Promise((ok, fail) => { const s = Date.now(); (function poll() {
      if (window.formercial) return window.formercial.ready.then(ok, fail)
      if (Date.now() - s > ${READY_MS}) return fail(new Error('render page never set window.formercial'))
      setTimeout(poll, 50) })() })`)

    return {
      async draw(seconds) {
        // One round trip, not two: drawing the frame and asking what went
        // wrong were separate evaluates, and at 30 fps for a minute that is
        // 1800 round trips spent on the asking alone.
        const errors = await evaluate<Record<string, string>>(
          `(window.formercial.frame(${seconds}), window.formercial.errors())`,
        )
        // PNG, not JPEG. Chromium's screenshot JPEG is 4:2:0 at every quality
        // setting, including 100, so a picture that is mostly text and
        // one-pixel hairlines went through two lossy generations before
        // delivery. The lossless capture is about a third slower per frame and
        // the delivered file comes out smaller, because x264 stops spending
        // bits coding the JPEG's own ringing. Delivery stays yuv420p: hardware
        // decoders refuse High 4:4:4, and a 4:4:4 master belongs in a driver
        // of its own.
        const { data } = await page.send<{ data: string }>('Page.captureScreenshot', {
          format: 'png',
          optimizeForSpeed: true,
        })
        return { png: Buffer.from(data, 'base64'), errors }
      },
      close: () => page.close(),
    }
  } catch (err) {
    page.close()
    throw err
  }
}
