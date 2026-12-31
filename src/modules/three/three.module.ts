import { defineModule } from '@forinda/kickjs'
import { ThreeController } from './three.controller'

export const ThreeModule = defineModule({
  name: 'ThreeModule',
  build: () => ({
    routes() {
      return [{ path: '/three', controller: ThreeController }]
    },
  }),
})
