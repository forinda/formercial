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
import { Field, JsonField } from './field'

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

        if (field.enum) {
          // By position, not by text. A numeric enum reaches here as [1, 2], and
          // a select hands back "2" — which its own schema then rejects, so the
          // project would fail to save. The index keeps each value's own type,
          // for numbers, strings and a mix of both.
          const options = field.enum
          return (
            <Field id={at} key={key} label={label}>
              <Select
                id={at}
                value={String(
                  Math.max(
                    0,
                    options.findIndex((o) => o === current),
                  ),
                )}
                onChange={(e) => onChange({ [key]: options[Number(e.target.value)] })}
              >
                {options.map((option, i) => (
                  <option key={String(option)} value={String(i)}>
                    {String(option)}
                  </option>
                ))}
              </Select>
            </Field>
          )
        }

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

        // One per line reads well, but only while no item contains a newline:
        // ["a\nb"] and ["a", "b"] would look the same, and editing the text would
        // split the original item in two. Such a value falls through to JSON.
        const lineEditable =
          field.type === 'array' &&
          field.items?.type === 'string' &&
          (!Array.isArray(current) || (current as string[]).every((v) => !String(v).includes('\n')))

        if (lineEditable)
          return (
            <Field id={at} key={key} label={`${label} (one per line)`}>
              <Textarea
                id={at}
                rows={4}
                value={Array.isArray(current) ? (current as string[]).join('\n') : ''}
                // An empty box is an empty list, not a list holding one empty
                // string: "".split("\n") is [""], which the schema accepts.
                onChange={(e) =>
                  onChange({ [key]: e.target.value === '' ? [] : e.target.value.split('\n') })
                }
              />
            </Field>
          )

        // Anything deeper — a nested object, a list of objects — as JSON, through
        // the editor's own JSON field rather than a second one written here. It
        // checks what is typed against that field's schema, shows why a value is
        // refused, and follows an undo or a restore instead of keeping a stale
        // draft on screen.
        return (
          <JsonField
            id={at}
            key={key}
            label={`${label} (JSON)`}
            value={current}
            schema={schema.shape[key] as z.ZodType<unknown>}
            empty={undefined}
            onChange={(v) => onChange({ [key]: v })}
          />
        )
      })}
    </>
  )
}
