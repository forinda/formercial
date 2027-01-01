import { Controller, Get } from '@forinda/kickjs'
import { McpTool } from '@forinda/kickjs-mcp'
import { themes } from '@/core/project/themes'
import { presets } from '@/presets'

@Controller()
export class PresetsController {
  /** Ready-made commercials a new project can start from. */
  @McpTool({
    name: 'list_presets',
    description: 'Ready-made 30-second commercials create_project can start from.',
    annotations: { readOnlyHint: true },
  })
  @Get('/')
  list() {
    return presets().map(({ id, title, description, lang }) => ({ id, title, description, lang }))
  }

  /** Named looks a project can be started in, or switched to in the editor. */
  @McpTool({
    name: 'list_themes',
    description:
      'Named looks: eight colors and three fonts each. Pass one as `theme` to create_project, or write its colors into a project yourself.',
    annotations: { readOnlyHint: true },
  })
  @Get('/themes')
  themes() {
    return themes().map(({ id, title, description, theme }) => ({
      id,
      title,
      description,
      colors: theme.colors,
      fonts: theme.fonts,
    }))
  }
}
