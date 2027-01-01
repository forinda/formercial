import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { z } from 'zod'
import { Label } from '@/client/components/ui/label'
import { Textarea } from '@/client/components/ui/textarea'

/** A label over its control, and under it the hint the field carries, if any. */
export function Field(props: {
  id: string
  label: ReactNode
  /** What this field is for, shown under the control. */
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="grid flex-1 content-start gap-1.5">
      <Label htmlFor={props.id} className="font-normal text-muted-foreground">
        {props.label}
      </Label>
      {props.children}
      {props.hint ? <p className="text-muted-foreground text-xs">{props.hint}</p> : null}
    </div>
  )
}

/** Controls that belong together, named. */
export function Group(props: { title: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="grid gap-2.5 border-t pt-3">
      <legend className="float-left mb-2.5 w-full font-medium">{props.title}</legend>
      {props.children}
    </fieldset>
  )
}

/** A value as JSON, checked against its schema: nothing changes until what's typed is valid. */
export function JsonField<T>(props: {
  id: string
  label: string
  /** What this value is for, shown under the box. */
  hint?: ReactNode
  value: T
  schema: z.ZodType<T>
  /** Empty text means this; a field without it must always hold something. */
  empty?: T
  onChange(value: T): void
}) {
  const shown = (v: T) => (v === props.empty ? '' : JSON.stringify(v, null, 2))
  const [text, setText] = useState(() => shown(props.value))
  const [error, setError] = useState('')
  // Another scene, an undo or a restore: show what's there now, but never rewrite
  // what's being typed with the defaults its own edit just filled in.
  const sent = useRef(props.value)
  useEffect(() => {
    if (props.value === sent.current) return
    sent.current = props.value
    setText(shown(props.value))
    setError('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value])
  const send = (value: T) => {
    sent.current = value
    setError('')
    props.onChange(value)
  }
  return (
    <Field hint={props.hint} id={props.id} label={props.label}>
      <Textarea
        id={props.id}
        rows={12}
        spellCheck={false}
        className="font-mono text-xs"
        aria-invalid={!!error}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          if (!e.target.value.trim() && 'empty' in props) return send(props.empty as T)
          try {
            const parsed = props.schema.safeParse(JSON.parse(e.target.value))
            if (parsed.success) return send(parsed.data)
            const [issue] = parsed.error.issues
            setError(`${issue.path.join('.') || 'value'}: ${issue.message}`)
          } catch (err) {
            setError((err as Error).message)
          }
        }}
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </Field>
  )
}
