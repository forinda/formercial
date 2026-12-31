// A form for a block nobody wrote a form for.
//
// The nineteen blocks that ship here each have a hand-written editor, and they
// keep it: they are better than anything generated from a schema. But a block a
// plugin registers had no editor at all — it drew in the player, rendered in a
// video, and could only be changed by editing JSON by hand, which makes it
// unusable for anyone who is not the plugin's author.
//
// So this reads the schema the block registered and renders what it can. It is
// deliberately plain. #156 wants a field renderer per JSON Schema shape with
// ordering and grouping; this covers the shapes a block's own options actually
// take, and gives anything else a JSON box rather than hiding it.
import { useId } from 'react'
import { z } from 'zod'
import { Input } from '@/client/components/ui/input'
import { Select } from '@/client/components/ui/select'
import { Textarea } from '@/client/components/ui/textarea'
import { Field } from './field'

type Json = { type?: string; enum?: unknown[]; items?: Json; description?: string }
type Shape = { properties?: Record<string, Json>; required?: string[] }

/** Sentence case from a schema key, so `strokeWidth` reads as `Stroke width`. */
const labelFor = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`)
    .replace(/^./, (c) => c.toUpperCase())

/**
 * The block's own options, as JSON Schema. `unrepresentable: 'any'` keeps a
 * refine or a transform from throwing here — the field simply falls through to
 * the JSON box, which is better than no form at all.
 */
function shapeOf(schema: z.ZodObject): Shape | undefined {
  try {
    return z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Shape
  } catch {
    return undefined
  }
}

export function SchemaForm({
  schema,
  value,
  onChange,
}: {
  schema: z.ZodObject
  value: Record<string, unknown>
  onChange(patch: Record<string, unknown>): void
}) {
  const id = useId()
  const shape = shapeOf(schema)
  const props = Object.entries(shape?.properties ?? {}).filter(([key]) => key !== 'type')

  if (props.length === 0)
    return (
      <p className="text-muted-foreground text-xs">
        This block’s options cannot be shown as a form. Edit it as JSON in the project file.
      </p>
    )

  return (
    <>
      {props.map(([key, field]) => {
        const at = `${id}-${key}`
        const label = labelFor(key)
        const current = value[key]

        if (field.enum)
          return (
            <Field id={at} key={key} label={label}>
              <Select
                id={at}
                value={String(current ?? '')}
                onChange={(e) => onChange({ [key]: e.target.value })}
              >
                {field.enum.map((option) => (
                  <option key={String(option)} value={String(option)}>
                    {String(option)}
                  </option>
                ))}
              </Select>
            </Field>
          )

        if (field.type === 'number' || field.type === 'integer')
          return (
            <Field id={at} key={key} label={label}>
              <Input
                id={at}
                type="number"
                value={current === undefined ? '' : String(current)}
                // Empty means "not set", not zero: a cleared field must not
                // silently become 0 and change what the block draws.
                onChange={(e) =>
                  onChange({ [key]: e.target.value === '' ? undefined : Number(e.target.value) })
                }
              />
            </Field>
          )

        if (field.type === 'boolean')
          return (
            <Field id={at} key={key} label={label}>
              <input
                id={at}
                type="checkbox"
                checked={current === true}
                onChange={(e) => onChange({ [key]: e.target.checked })}
              />
            </Field>
          )

        if (field.type === 'string')
          return (
            <Field id={at} key={key} label={label}>
              <Input
                id={at}
                value={String(current ?? '')}
                onChange={(e) => onChange({ [key]: e.target.value })}
              />
            </Field>
          )

        if (field.type === 'array' && field.items?.type === 'string')
          return (
            <Field id={at} key={key} label={`${label} (one per line)`}>
              <Textarea
                id={at}
                rows={4}
                value={Array.isArray(current) ? (current as string[]).join('\n') : ''}
                onChange={(e) => onChange({ [key]: e.target.value.split('\n') })}
              />
            </Field>
          )

        // Anything deeper — a nested object, a list of objects — as JSON. Plain,
        // but editable, and it says what went in rather than dropping the field.
        return (
          <Field id={at} key={key} label={`${label} (JSON)`}>
            <Textarea
              id={at}
              rows={3}
              className="font-mono text-xs"
              defaultValue={current === undefined ? '' : JSON.stringify(current)}
              onChange={(e) => {
                try {
                  onChange({
                    [key]: e.target.value === '' ? undefined : JSON.parse(e.target.value),
                  })
                } catch {
                  // Mid-typing JSON is not valid JSON; keep the last good value
                  // rather than wiping the field on every keystroke.
                }
              }}
            />
          </Field>
        )
      })}
    </>
  )
}
