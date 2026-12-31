// The app's declaration of Formercial's settings.
//
// The schema lives in core/settings.ts with no framework behind it, because the
// headless renderer reads the same variables and cannot carry one. This is the
// other half: declaring the section to kickjs, so a bad value fails startup
// naming the variable and `kick env example` writes the list into .env.example.
import { defineSettings } from '@forinda/kickjs'
import { FormercialSchema } from '@/core/settings'

export const FormercialEnv = defineSettings('FORMERCIAL', FormercialSchema)
