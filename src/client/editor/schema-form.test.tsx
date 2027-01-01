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
    // Options carry their position as the value, so each keeps its own type; the
    // user still reads the value itself.
    expect(html).toContain('>left</option>')
    // A list of strings is one per line, like the built-in editors show them.
    expect(html).toContain('a\nb')
    // The discriminator is not an option anyone edits.
    expect(html).not.toContain('myorg/gauge')
  })

  test('a key reads as a label, not as a key', () => {
    expect(render(z.object({ strokeWidth: z.number() }))).toContain('Stroke width')
  })

  test('a numeric enum carries its value, not the text of it', () => {
    // A select hands back a string. For a numeric enum the block would then hold
    // "20" where its own schema demands 20, and the project would fail to save.
    // The option's value is its position, so the number itself goes back.
    //
    // 10 and 20 are chosen so an index can never be mistaken for a value: with
    // the fix the options are value="0" and value="1", without it value="10" and
    // value="20". An enum of 1 and 2 would have passed either way.
    const schema = z.object({ speed: z.enum({ Slow: 10, Fast: 20 }) })
    const html = renderToStaticMarkup(
      <SchemaForm schema={schema} value={{ speed: 20 }} onChange={() => {}} />,
    )
    expect(html).toContain('<option value="0"')
    expect(html).toContain('<option value="1"')
    expect(html).not.toContain('value="10"')
    expect(html).not.toContain('value="20"')
    // What the user reads is still the value, not its position.
    expect(html).toContain('>10</option>')
    expect(html).toContain('>20</option>')
    // And the one in the block is the one shown as chosen.
    expect(html).toMatch(/<option value="1"[^>]*selected/)
  })

  test('a cleared list is empty, not a list holding nothing', () => {
    // "".split("\n") is [""], which z.array(z.string()) accepts, so save-time
    // checking would not catch the extra item.
    const html = render(z.object({ rows: z.array(z.string()) }), { rows: [] })
    expect(html).toContain('</textarea>')
  })

  test('a list item containing a newline is not line-edited', () => {
    // ["a\nb"] and ["a", "b"] would look identical one-per-line, and editing the
    // text would split the original item. It goes to the JSON field instead.
    const html = render(z.object({ rows: z.array(z.string()) }), { rows: ['a\nb'] })
    expect(html).toContain('Rows (JSON)')
    expect(html).not.toContain('Rows (one per line)')
  })

  test('anything deeper is a JSON box, not a dropped field', () => {
    // Better plain than invisible: a field with no renderer would otherwise be
    // uneditable and give no sign that it exists.
    const html = render(z.object({ points: z.array(z.object({ x: z.number() })) }), {
      points: [{ x: 1 }],
    })
    expect(html).toContain('Points (JSON)')
    expect(html).toContain('&quot;x&quot;: 1')
  })

  test('a schema with nothing to show says so instead of rendering an empty form', () => {
    expect(render(z.object({ type: z.literal('myorg/mark') }))).toContain(
      'cannot be shown as a form',
    )
  })

  test('a title names the field, so URL is not shown as Url', () => {
    const html = render(z.object({ url: z.string().meta({ title: 'URL' }) }), { url: 'a.com' })
    expect(html).toContain('>URL</label>')
    expect(html).not.toContain('>Url</label>')
  })

  test('describe() is shown, not dropped, whatever shape the field is', () => {
    // Including the JSON box: an author writes one `.describe()` and it should
    // not matter which renderer the field happens to land on.
    const html = render(
      z.object({
        speed: z.number().describe('how fast the needle moves'),
        points: z.array(z.object({ x: z.number() })).describe('where the marks go'),
      }),
      { speed: 3, points: [] },
    )
    expect(html).toContain('how fast the needle moves')
    expect(html).toContain('where the marks go')
    // Under the control, not above it: a hint above the input reads as part of
    // the label and pushes the field it explains off the first screen.
    expect(html.indexOf('how fast the needle moves')).toBeGreaterThan(html.indexOf('type="number"'))
  })

  test('min and max reach the input, so the stepper agrees with the schema', () => {
    const html = render(z.object({ size: z.number().min(2).max(8) }), { size: 4 })
    expect(html).toContain('max="8"')
    expect(html).toContain('min="2"')
  })

  test('a field with no title still reads as a sentence', () => {
    expect(render(z.object({ strokeWidth: z.number() }), { strokeWidth: 1 })).toContain(
      '>Stroke width</label>',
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
