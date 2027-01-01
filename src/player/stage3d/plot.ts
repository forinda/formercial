// The graph beside the motion: the ball rises and falls, and the curve says
// that it is a parabola.
//
// The curve is sampled from the timeline between the start of the scene and
// the moment being drawn, so it draws itself as the motion runs and holds
// nothing between frames: the same curve whatever order the frames come in.
import * as THREE from 'three'
import { liveTexture } from './text'
import { velocityAt } from './overlay'
import type { StageState } from './timeline'

export interface PlotSpec {
  from: string
  quantity: 'height' | 'speed' | 'travel'
  size: [number, number]
  seconds: number
  top?: number
  points: number
  color: string
  label: string
}

type At = (t: number) => StageState

/** The canvas the curve is drawn on, big enough to stay sharp at 1080p. */
const BOARD = [1024, 640] as const
const PAD = [96, 56] as const

/**
 * What is being plotted, at one moment.
 *
 * Speed is read through the same centred difference the velocity arrow uses,
 * so the arrow and the curve can never disagree about how fast something is
 * going.
 */
export function readQuantity(
  a: Pick<PlotSpec, 'from' | 'quantity'>,
  seconds: number,
  stageAt: At,
): number | undefined {
  const actor = stageAt(seconds).actors.get(a.from)
  if (!actor) return undefined
  if (a.quantity === 'height') return actor.position[1]
  if (a.quantity === 'travel') return actor.travelled
  const v = velocityAt(a.from, seconds, stageAt)
  return v ? Math.hypot(...v) : undefined
}

/** The curve so far: one reading per sample, from the start of the scene to now. */
export function curveTo(a: PlotSpec, seconds: number, stageAt: At): number[] {
  const upto = Math.min(seconds, a.seconds)
  if (upto <= 0) return []
  const gap = a.seconds / (a.points - 1)
  const out: number[] = []
  // Counted out rather than walked along: a `seconds` small enough for the
  // step to round to zero would otherwise be a loop that never ends and a
  // list that never stops growing, and the budget cannot save a tab from a
  // loop that is still in its first frame.
  for (let i = 0; i < a.points; i++) {
    const t = i * gap
    if (t > upto + gap * 1e-6) break
    const value = readQuantity(a, t, stageAt)
    if (value === undefined) return []
    out.push(value)
  }
  return out
}

/**
 * The top of the scale.
 *
 * Fixed when the scene says so. Otherwise it grows to fit what has been
 * plotted, in whole steps rather than continuously: a scale that slides a
 * little every frame makes a still curve look like it is breathing.
 */
export function topOf(a: PlotSpec, curve: number[]): number {
  if (a.top !== undefined) return a.top
  const high = Math.max(1e-3, ...curve.map(Math.abs))
  const step = 10 ** Math.floor(Math.log10(high)) / 2
  return Math.ceil(high / step) * step
}

const AXIS = '#8aa0b8'

export function buildPlot(
  a: PlotSpec,
  font = 'sans-serif',
  ink = '#e8eef6',
): { root: THREE.Object3D; watch(seconds: number, stageAt: At): void } {
  const live = liveTexture(BOARD[0], BOARD[1])
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(a.size[0], a.size[1]),
    new THREE.MeshBasicMaterial({ map: live.texture, transparent: true, depthWrite: false }),
  )
  const root = new THREE.Group()
  root.add(board)
  const [w, h] = BOARD
  const [padX, padY] = PAD
  let drawn = ''

  return {
    root,
    watch(seconds, stageAt) {
      const curve = curveTo(a, seconds, stageAt)
      const top = topOf(a, curve)
      // Redrawn only when the picture would differ: a frame that adds no
      // sample is the same picture, and redrawing it is an upload wasted.
      const key = `${curve.length}:${top}:${curve[curve.length - 1]?.toFixed(3) ?? ''}`
      if (key === drawn) return
      drawn = key
      live.draw((c) => {
        c.fillStyle = 'rgba(10, 16, 24, 0.82)'
        c.fillRect(0, 0, w, h)
        c.strokeStyle = AXIS
        c.lineWidth = 3
        c.beginPath()
        c.moveTo(padX, padY / 2)
        c.lineTo(padX, h - padY)
        c.lineTo(w - padY / 2, h - padY)
        c.stroke()
        c.fillStyle = AXIS
        c.font = `500 34px "${font}", sans-serif`
        c.textAlign = 'right'
        c.textBaseline = 'middle'
        c.fillText(String(Number(top.toPrecision(3))), padX - 14, padY / 2 + 8)
        c.fillText('0', padX - 14, h - padY)
        c.textAlign = 'center'
        c.fillText(`${a.seconds}s`, w - padY / 2, h - padY + 34)
        if (a.label) {
          c.fillStyle = ink
          c.font = `600 40px "${font}", sans-serif`
          c.textAlign = 'left'
          c.fillText(a.label, padX, 40)
        }
        if (curve.length < 2) return
        const x = (i: number) => padX + ((w - padX - padY / 2) * i) / (a.points - 1)
        const y = (v: number) =>
          h - padY - (h - padY - padY / 2) * Math.max(0, Math.min(1, v / top))
        c.strokeStyle = a.color
        c.lineWidth = 7
        c.lineJoin = 'round'
        c.beginPath()
        curve.forEach((v, i) => (i ? c.lineTo(x(i), y(v)) : c.moveTo(x(i), y(v))))
        c.stroke()
        // A dot on the newest reading, so the eye has the present moment and
        // not only the history.
        c.fillStyle = a.color
        c.beginPath()
        c.arc(x(curve.length - 1), y(curve[curve.length - 1]!), 12, 0, Math.PI * 2)
        c.fill()
      })
    },
  }
}
