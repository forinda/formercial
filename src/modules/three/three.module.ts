import { defineModule } from '@forinda/kickjs'
import { ThreeController } from './three.controller'

export const ThreeModule = defineModule({
  name: 'ThreeModule',
  build: () => ({
    routes() {
      // Outside the API prefix and its version: the two loaders are told a fixed
      // path at build time and fetch their decoders from it by name, so the URL
      // they ask for has to be the URL this is mounted at — /api/v1/three was a
      // route nothing ever requested.
      return [
        {
          path: '/three',
          controller: ThreeController,
          prefix: false as const,
          version: false as const,
        },
      ]
    },
  }),
})
