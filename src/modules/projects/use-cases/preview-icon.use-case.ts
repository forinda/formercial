import { HttpException, Service } from '@forinda/kickjs'
import { iconSvg } from '@/core/assets/icons'

@Service()
export class PreviewIconUseCase {
  async execute(name: string) {
    const svg = await iconSvg(name).catch((err: Error) => {
      throw new HttpException(502, err.message)
    })
    // Someone else's SVG, served from our origin so the editor can show it
    // without the page reaching another one. Sandboxed like any other file
    // the app serves on behalf of a third party: opened on its own it can
    // show, not act. Shown in an <img>, where script would not run anyway.
    return new Response(svg, {
      headers: {
        'content-type': 'image/svg+xml',
        'content-security-policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'",
        'x-content-type-options': 'nosniff',
        'cache-control': 'private, max-age=86400',
      },
    })
  }
}
