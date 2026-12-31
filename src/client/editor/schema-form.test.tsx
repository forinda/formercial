// Rendered with react-dom/server, which is already a dependency: enough to prove
// each schema shape reaches a real input, without pulling in a DOM test library.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { z } from 'zod'
import { SchemaForm } from './schema-form'

const render = (schema: z.ZodObject, value: Record<string, unknown> = {}) =>
  renderToStaticMarkup(<SchemaForm schema={schema} value={value} onChange={() => {}} />)

describe('the form a plugin block gets from its schema', () => {
  test('each shape a block option takes reaches an input of its own', () => {
    const html = render(
      z.object({
        type: z.literal('myorg/gauge'),
        label: z.string(),
        size: z.number(),
        showTicks: z.boolean(),
        align: z.enum(['left', 'right']),
        rows: z.array(z.string()),
      }),
      { label: 'Speed', size: 12, showTicks: true, align: 'right', rows: ['a', 'b'] },
    )
    expect(html).toContain('value="Speed"')
    expect(html).toContain('type="number"')
    expect(html).toContain('value="12"')
    expect(html).toContain('type="checkbox"')
    expect(html).toContain('<option value="left"')
    // A list of strings is one per line, like the built-in editors show them.
    expect(html).toContain('a\nb')
    // The discriminator is not an option anyone edits.
    expect(html).not.toContain('myorg/gauge')
  })

  test('a key reads as a label, not as a key', () => {
    expect(render(z.object({ strokeWidth: z.number() }))).toContain('Stroke width')
  })

  test('anything deeper is a JSON box, not a dropped field', () => {
    // Better plain than invisible: a field with no renderer would otherwise be
    // uneditable and give no sign that it exists.
    const html = render(z.object({ points: z.array(z.object({ x: z.number() })) }), {
      points: [{ x: 1 }],
    })
    expect(html).toContain('Points (JSON)')
    expect(html).toContain('[{&quot;x&quot;:1}]')
  })

  test('a schema with nothing to show says so instead of rendering an empty form', () => {
    expect(render(z.object({ type: z.literal('myorg/mark') }))).toContain(
      'cannot be shown as a form',
    )
  })

  test('a refine on the schema does not stop the form appearing', () => {
    // I expected toJSONSchema to refuse this and the form to fall back to its
    // message. It does not: with unrepresentable 'any' the fields come through,
    // which is the better outcome, so this pins the behaviour rather than the
    // guess. The try/catch in shapeOf stays as the floor under it.
    const html = render(
      z.object({ label: z.string() }).refine(() => true) as unknown as z.ZodObject,
      { label: 'x' },
    )
    expect(html).toContain('value="x"')
    expect(html).not.toContain('cannot be shown as a form')
  })
})
