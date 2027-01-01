// project.json: what a commercial is. The app, the CLI and hand edits all go
// through parseProject, so a file that loads anywhere loads everywhere.
import { z } from 'zod'

export const FORMATS = {
  '16:9': [1920, 1080],
  '9:16': [1080, 1920],
  '1:1': [1080, 1080],
} as const
export type Format = keyof typeof FORMATS
/** The formats, as a list, for the schemas that let a scene or block pick some. */
export const FORMAT_NAMES = Object.keys(FORMATS) as [Format, ...Format[]]
/** How big --u is per format, in 1% of the frame's width: larger where the frame is narrower. */
export const UNIT: Record<Format, number> = { '16:9': 1, '1:1': 1.35, '9:16': 1.85 }

export const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/

/** A project folder name from a display name: "@forinda/kickjs-db" → "forinda-kickjs-db". */
export const slugFrom = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56) || 'project'

const format = z.enum(['16:9', '9:16', '1:1'])
const codeLang = z.enum(['ts', 'js', 'py', 'c', 'java', 'sql', 'json', 'plain'])
// Seconds into the scene when a block appears.
const at = z.number().min(0).optional()
// Seconds into the scene when a block leaves, fading and dropping away.
//
// It never lengthens the scene: sceneNeeds covers what a block needs in order
// to arrive, and an exit is the author saying something should be gone by then,
// not that the scene owes it more time. An `out` past the end of the scene
// simply never happens.
const out = z.number().min(0).optional()
/**
 * The formats a scene or block appears in. Left out, it appears in all of them.
 *
 * One project renders to every format, reflowed by CSS, and that stays the
 * design: splitting a project in two means two scene lists, two sets of voice
 * clips and silent drift between them. This is the narrow way out for the
 * cases CSS cannot reflow — a wide-only diagram, a tall-only stack — without
 * forking anything. A scene nobody shows in a format takes no time and no
 * voice there, so the rest of the video closes up around it.
 */
const only = z.array(z.enum(FORMAT_NAMES)).nonempty().optional()

/** Whether a scene or block is shown in this format. */
export const shownIn = (thing: { only?: readonly Format[] }, format?: Format) =>
  !format || !thing.only || thing.only.includes(format)

const tone = z.enum(['fg', 'muted', 'accent', 'good', 'bad'])
// One thing a doodle draws: a line along an SVG path, or a handwritten label.
// Each starts when the last one ends, unless it says when with `at`.
const DoodleItemSchema = z.union([
  z.strictObject({
    d: z.string().min(1),
    tone: tone.default('fg'),
    width: z.number().min(0).default(6),
    at,
    out,
    seconds: z.number().min(0).default(0.8),
    /** A color that fades in inside the shape while it's drawn. */
    fill: tone.optional(),
    fillOpacity: z.number().min(0).max(1).default(1),
    /** Dots moving along the path, in viewBox units a second; negative runs backwards. */
    flow: z
      .strictObject({
        count: z.number().int().min(1).max(100),
        speed: z.number(),
        tone: tone.default('accent'),
        size: z.number().positive().default(11),
        at,
      })
      .optional(),
    /** Items sharing a group stay together when a wide drawing is laid out for 9:16. */
    group: z.string().max(40).optional(),
  }),
  z.strictObject({
    text: z.string().min(1),
    x: z.number(),
    y: z.number(),
    size: z.number().positive().default(56),
    tone: tone.default('fg'),
    at,
    out,
    seconds: z.number().min(0).default(0.8),
    /** Draw in the theme's mono font, for code and commands learners must read exactly. */
    mono: z.boolean().optional(),
    /** Items sharing a group stay together when a wide drawing is laid out for 9:16. */
    group: z.string().max(40).optional(),
  }),
])

const ARRAY_MOVES = ['compare', 'swap', 'lift', 'shift', 'drop', 'mark', 'dim'] as const

const arrayFields = {
  /** Show how many comparisons have happened so far. */
  count: z.boolean().default(true),
  /** What's in the row, left to right. */
  values: z
    .array(z.union([z.number(), z.string()]))
    .min(1)
    .max(20),
  /** What happens to it, in order. Slots are numbered from 0. */
  steps: z
    .array(
      z
        .strictObject({
          do: z.enum(ARRAY_MOVES),
          a: z.number().int().min(0).max(19),
          b: z.number().int().min(0).max(19).optional(),
          /** A short line shown under the row from this step on. */
          note: z.string().optional(),
          at,
          seconds: z.number().min(0).default(0.6),
        })
        .superRefine((step, ctx) => {
          // compare may look at one slot alone, like a search checking each value.
          if ((step.do === 'swap' || step.do === 'shift') && step.b === undefined) {
            ctx.addIssue({ code: 'custom', path: ['b'], message: `${step.do} needs a slot b` })
          }
        }),
    )
    .max(2000)
    .default([]),
}
/** What the editor checks a typed array block against. */
export const ArrayValuesSchema = arrayFields.values
export const ArrayStepsSchema = arrayFields.steps

/** What the editor checks a typed stack block's steps against. */
export const StackStepsSchema = z
  .array(
    z
      .strictObject({
        do: z.enum(['push', 'set', 'pop', 'note']),
        /** push: the frame's name. set: which variable. */
        name: z.string().optional(),
        /** push: the frame's variables and their first values. */
        vars: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
        /** set: the new value. */
        value: z.union([z.string(), z.number()]).optional(),
        /** set: which frame down from the top; 0 is the top. */
        frame: z.number().int().min(0).default(0),
        /** A short line shown under the stack from this step on. */
        note: z.string().optional(),
        at,
        seconds: z.number().min(0).default(0.6),
      })
      .superRefine((step, ctx) => {
        if ((step.do === 'push' || step.do === 'set') && step.name === undefined) {
          ctx.addIssue({ code: 'custom', path: ['name'], message: `${step.do} needs a name` })
        }
        if (step.do === 'set' && step.value === undefined) {
          ctx.addIssue({ code: 'custom', path: ['value'], message: 'set needs a value' })
        }
      }),
  )
  .max(2000)
  .default([])

/** What the editor checks a run block's extra tabs against. */
export const RunFilesSchema = z
  .array(z.strictObject({ name: z.string().min(1).max(60), source: z.string() }))
  .max(5)
  .default([])
/** The same for an editor block, whose extra files are context beside the one being typed. */
export const CodeFilesSchema = RunFilesSchema

/** What the editor checks a typed run block's steps against. */
const runValue = z.union([z.string(), z.number()])
export const RunStepsSchema = z
  .array(
    z.strictObject({
      /** Switch to this tab, by its name; later steps stay on it. */
      file: z.string().optional(),
      /** The line running now, from 1, in the tab shown. */
      line: z.number().int().min(1).optional(),
      /** Take the top frame off the stack, first. */
      pop: z.boolean().optional(),
      /** Then put a new frame on top, with its variables. */
      push: z.string().max(60).optional(),
      vars: z.record(z.string(), runValue).optional(),
      /** Then change variables in the top frame. */
      set: z.record(z.string(), runValue).optional(),
      /** A line the program prints. */
      print: z.string().optional(),
      /** An item going into a box, or out of it; with no item, the oldest leaves. */
      add: z.strictObject({ box: z.string(), item: z.string() }).optional(),
      take: z.strictObject({ box: z.string(), item: z.string().optional() }).optional(),
      /** Only these stay bright: "code", "stack", "output" or a box id. An empty list clears it. */
      focus: z.array(z.string()).optional(),
      /** A move on the block's values, as in an array block. */
      array: z
        .strictObject({
          do: z.enum(ARRAY_MOVES),
          a: z.number().int().min(0).max(19),
          b: z.number().int().min(0).max(19).optional(),
        })
        .optional(),
      /** Circle this text on the current line. */
      ring: z.string().min(1).optional(),
      /** A short line shown under the code from this step on. */
      note: z.string().optional(),
      at,
      seconds: z.number().min(0).default(0.6),
    }),
  )
  .max(2000)
  .default([])

/** What the editor checks a revise block's chapter names against. */
export const ReviseChaptersSchema = z.array(z.string().min(1).max(30)).max(8).default([])

/** A revise block's steps: the file at each step, whole; what changed is worked out. */
export const ReviseStepsSchema = z
  .array(
    z.strictObject({
      source: z.string(),
      /** Which of `chapters`, from 0. Default: the step before's. */
      chapter: z.number().int().min(0).optional(),
      card: z
        .strictObject({
          tag: z.string().max(30).optional(),
          title: z.string().min(1),
          text: z.string().optional(),
        })
        .optional(),
      /** Circle this text on this line, from 1. */
      ring: z.strictObject({ line: z.number().int().min(1), text: z.string().min(1) }).optional(),
      at,
      seconds: z.number().min(0).default(0.8),
    }),
  )
  .min(1)
  .max(200)

const viewBox = z.string().regex(/^-?\d+(\.\d+)? -?\d+(\.\d+)? \d+(\.\d+)? \d+(\.\d+)?$/, {
  error: 'four numbers, like "0 0 1600 720"',
})

/** Also what the editor checks typed strokes against, so they get the same defaults. */
export const DoodleStrokesSchema = z.array(DoodleItemSchema)
export const DoodleTallSchema = z.strictObject({
  viewBox: viewBox.default('0 0 900 1400'),
  strokes: DoodleStrokesSchema,
})

// A 3D scene as plain data: things to place, and a timeline of what they do.
/**
 * Characters a second, for the blocks that type.
 *
 * Bounded at both ends. Below about one a character a line takes most of a
 * lesson, and above two hundred the picture is a paste rather than typing —
 * but the reason for a ceiling is the keystroke audio, which does a fixed
 * piece of work per character: an unbounded `cps` is an unbounded amount of
 * synthesis from one line of a project file.
 */
const cps = z.number().positive().max(200)

const vec3 = z.tuple([z.number(), z.number(), z.number()])
const hex = z.string().regex(/^#[0-9a-fA-F]{3,8}$/)
const actorBase = {
  id: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/)
    // The timeline uses this name for the camera itself.
    .refine((id) => id !== 'camera', '"camera" is reserved for the camera'),
  position: vec3.default([0, 0, 0]),
  /** Degrees around the vertical axis. */
  rotate: z.number().default(0),
  /** Degrees around the side-to-side axis: nose up and down. */
  tilt: z.number().default(0),
  /** Degrees around the forward axis: a lean, or a banking turn. */
  roll: z.number().default(0),
  /** One number for all three axes, or `[x, y, z]` to stretch it. */
  scale: z.union([z.number().positive(), vec3]).default(1),
  /**
   * Another actor's id. This one's position, rotation and scale are then
   * measured inside that actor, so it moves with it: a laptop on a desk that
   * slides, a box on a conveyor, a logo in a hand.
   *
   * Declared, never animated. The hierarchy is fixed before the first frame is
   * drawn, so a frame still depends on nothing but its own time — re-parenting
   * during a draw would be state, and state breaks frame-order independence.
   */
  parent: z.string().optional(),
  hidden: z.boolean().default(false),
}
const surface = {
  color: hex.default('#c8c8c8'),
  rough: z.number().min(0).max(1).default(0.75),
  metal: z.number().min(0).max(1).default(0),
  /** A glossy top coat, for paint and glass. */
  coat: z.number().min(0).max(1).default(0),
  /** How strongly it lights itself. */
  glow: z.number().min(0).default(0),
  /**
   * How much light passes through it: 1 is glass, 0 is solid.
   *
   * This is what makes glass and liquid, and it needs something around the
   * scene to refract — which every light mode now has.
   */
  through: z.number().min(0).max(1).default(0),
  /** How much it bends what passes through. 1.5 is glass, 1.33 water, 2.4 diamond. */
  ior: z.number().min(1).max(2.5).default(1.5),
  /** How thick it is for light crossing it, in world units. Flat glass can stay 0. */
  thickness: z.number().min(0).default(0),
  /** A soft retroreflective bloom at the edges: velvet, wool, dust. */
  sheen: z.number().min(0).max(1).default(0),
  /** A thin film that splits light into colour: soap, oil, anodised metal. */
  iridescence: z.number().min(0).max(1).default(0),
  /** Stretches the highlight in one direction: brushed and spun metal. */
  anisotropy: z.number().min(0).max(1).default(0),
}
const positive = z.number().positive()
const BUILT_IN_ACTORS = z.discriminatedUnion('kind', [
  z.strictObject({
    ...actorBase,
    ...surface,
    kind: z.literal('box'),
    size: z.tuple([positive, positive, positive]),
  }),
  z.strictObject({
    ...actorBase,
    ...surface,
    kind: z.literal('cylinder'),
    radius: positive,
    height: positive,
  }),
  z.strictObject({
    ...actorBase,
    ...surface,
    kind: z.literal('cone'),
    radius: positive,
    height: positive,
  }),
  z.strictObject({ ...actorBase, ...surface, kind: z.literal('sphere'), radius: positive }),
  z.strictObject({ ...actorBase, ...surface, kind: z.literal('disc'), radius: positive }),
  z.strictObject({
    ...actorBase,
    ...surface,
    kind: z.literal('lathe'),
    /** [radius, height] points, spun around the vertical axis: bottles, cans, vases. */
    profile: z
      .array(z.tuple([z.number().min(0), z.number()]))
      .min(2)
      .max(200),
    /** A printed label that wraps around it. */
    label: z
      .strictObject({
        text: z.string().min(1),
        sub: z.string().optional(),
        y: z.number(),
        height: positive,
        paper: hex.default('#f5ecd9'),
        ink: hex.default('#4b2412'),
      })
      .optional(),
  }),
  z.strictObject({
    ...actorBase,
    kind: z.literal('road'),
    length: positive.max(1000).default(90),
    width: positive.max(1000).default(6),
  }),
  /**
   * Something moving along a path: traffic through pipes, a request through
   * services, water in a channel, current in a circuit.
   *
   * The tube does not move. What moves is the pattern drawn on it, offset as a
   * function of time — closed form, no state, nothing to step. That is what
   * makes it safe here: a frame of it depends on nothing but its own time, so
   * it can be drawn in any order, which a simulation could not promise.
   */
  /**
   * A graph laid out on the ground: services, a cluster, a pipeline, a state
   * machine, a dependency tree.
   *
   * The layout is the point. Hand-placing a dozen nodes is an afternoon, and
   * the afternoon starts again the moment one is added, so what is authored
   * here is `{ nodes, edges }` and the placement is worked out. It is worked
   * out once, when the scene is built, by a run of fixed length from a fixed
   * start — the same graph lands in the same places on every machine and in
   * every frame, which is what the drawing order demands.
   */
  /**
   * An arrow showing an actor's motion, worked out from the motion itself.
   *
   * What turns a moving object into a lesson. Keyed by hand beside the move it
   * describes, an arrow drifts out of sync the first time the move is edited;
   * derived from the actor's own state it cannot.
   */
  z.strictObject({
    ...actorBase,
    kind: z.literal('vector'),
    /** The actor whose motion it shows. */
    from: z.string().min(1),
    /** `velocity` is where it is going and how fast; `travel` is how far it has come. */
    quantity: z.enum(['velocity', 'travel']).default('velocity'),
    /** World units of arrow per unit of the quantity. */
    scale: positive.max(100).default(1),
    /** Longer than this and the arrow is clipped, so a fast actor stays legible. */
    max: positive.max(100).default(8),
    color: hex.default('#e8eef6'),
    /** How thick the shaft is. */
    width: positive.max(5).default(0.08),
    /** Lifted off the actor's own origin, so it does not start inside it. */
    lift: z.number().min(-20).max(20).default(0),
  }),
  /**
   * The path an actor has taken, drawn behind it.
   *
   * Sampled from the timeline at build time? No: sampled from it per frame, at
   * times worked out from this one. It holds nothing between frames, which is
   * what lets a trail exist at all in a renderer that may draw frame 300
   * before frame 12.
   */
  z.strictObject({
    ...actorBase,
    kind: z.literal('trail'),
    from: z.string().min(1),
    /** How many seconds of the past it shows. */
    seconds: positive.max(60).default(1.5),
    /** How many samples make it up: more is smoother and costs more. */
    points: z.number().int().min(2).max(240).default(40),
    color: hex.default('#7fd1b9'),
    width: positive.max(5).default(0.05),
    /** It fades out towards the oldest end, rather than stopping dead. */
    fade: z.boolean().default(true),
  }),
  /**
   * A dimension line between two actors, with the distance written on it.
   *
   * The number is read off the timeline every frame rather than typed into
   * the scene, so a gap that changes is a measurement and not a caption that
   * was true once.
   */
  z.strictObject({
    ...actorBase,
    kind: z.literal('measure'),
    /** The two actors it spans. */
    from: z.string().min(1),
    to: z.string().min(1),
    /** Written after the number: `m`, `km`, `px`, whatever the scene means by a unit. */
    unit: z.string().max(12).default(''),
    /** Decimal places on the number. */
    digits: z.number().int().min(0).max(3).default(1),
    /** How far the line sits off the two actors, so it does not run through them. */
    lift: z.number().min(-20).max(20).default(0),
    color: hex.default('#e8eef6'),
    width: positive.max(5).default(0.04),
    /** The number can be left off, leaving a plain dimension line. */
    label: z.boolean().default(true),
  }),
  /**
   * The angle at one actor between two others, drawn as an arc with its degrees.
   *
   * An incline, a launch, a turn: the quantity the lesson is about is the
   * angle, and it is the one thing a scene of boxes cannot show by itself.
   */
  z.strictObject({
    ...actorBase,
    kind: z.literal('angle'),
    /** The corner. */
    at: z.string().min(1),
    /** The two actors the arms point at. */
    from: z.string().min(1),
    to: z.string().min(1),
    /** How far out from the corner the arc is drawn. */
    radius: positive.max(50).default(1),
    color: hex.default('#f2a33a'),
    width: positive.max(5).default(0.04),
    label: z.boolean().default(true),
  }),
  /**
   * The axes and the ground grid: where the origin is and how big a unit is.
   *
   * A scene of floating shapes has no scale until something says what one
   * unit looks like.
   */
  z.strictObject({
    ...actorBase,
    kind: z.literal('axes'),
    /** How far each axis runs from the origin. */
    size: positive.max(200).default(5),
    /** Squares of the grid per unit of length; 0 leaves the grid off. */
    grid: z.number().min(0).max(10).default(1),
    /** Marks along each axis, every unit. */
    ticks: z.boolean().default(true),
    color: hex.default('#8aa0b8'),
  }),
  /**
   * A stream of small things: smoke, sparks, dust, rain, a burst.
   *
   * Every particle's place is worked out from its own seed and the time,
   * with no step from the frame before — so a spark is in the same place on
   * frame 300 whether or not frame 299 was ever drawn, which is what lets a
   * render draw its frames in any order and in pieces.
   */
  z.strictObject({
    ...actorBase,
    kind: z.literal('particles'),
    /** How many are alive at once. */
    count: z.number().int().min(1).max(400).default(80),
    /** How long one lives, in seconds, before it starts again. */
    life: positive.max(30).default(1.6),
    /** How fast they leave, in units a second. */
    speed: positive.max(50).default(1.2),
    /** How wide the spray is, in degrees: 0 is a beam, 360 is every way. */
    spread: z.number().min(0).max(360).default(45),
    /** Which way it points before the spread opens it up. */
    direction: vec3.default([0, 1, 0]),
    /** Pull along the vertical, in units a second squared: negative falls. */
    gravity: z.number().min(-50).max(50).default(-1),
    /** How far from the middle they start. */
    spawn: z.number().min(0).max(20).default(0),
    /** How big one is when it is born. */
    size: positive.max(10).default(0.12),
    /** How big it is when it dies, as a share of `size`: 0 shrinks away. */
    growTo: z.number().min(0).max(10).default(1),
    color: hex.default('#f2c14e'),
    /** Fades out over its life, rather than blinking out at the end. */
    fade: z.boolean().default(true),
    /**
     * They add their light together, as sparks and fire do.
     *
     * Off for smoke, dust and rain: two puffs of additive smoke over each
     * other come out white.
     */
    glow: z.boolean().default(true),
    /**
     * They all start together, instead of spread through the life.
     *
     * A burst on impact, rather than a stream that has been going since the
     * scene began.
     */
    burst: z.boolean().default(false),
    /** The seed the directions come from: change it for a different spray. */
    seed: z.number().int().min(0).max(9999).default(1),
  }),
  /**
   * A graph of one actor's motion, drawn beside it as it happens.
   *
   * The plot is the second half of a physics explanation: the ball rises and
   * falls, and the curve beside it says that is a parabola. It is sampled
   * from the timeline from the start of the scene to now, so it draws itself
   * as the motion runs and is the same curve whatever order the frames are
   * drawn in.
   */
  z.strictObject({
    ...actorBase,
    kind: z.literal('plot'),
    /** The actor it plots. */
    from: z.string().min(1),
    /** `height` is its y, `speed` is how fast it is going, `travel` is how far it has come. */
    quantity: z.enum(['height', 'speed', 'travel']).default('height'),
    /** The board's width and height in world units. */
    size: z.tuple([positive.max(40), positive.max(40)]).default([4, 2.6]),
    /** Seconds of the scene along the bottom. */
    seconds: z.number().min(0.05).max(120).default(4),
    /** The top of the scale. Left out, it grows to fit what has been plotted. */
    top: positive.max(1000).optional(),
    /** How many points are sampled across the width. */
    points: z.number().int().min(8).max(400).default(120),
    color: hex.default('#7fd1b9'),
    label: z.string().max(40).default(''),
  }),
  /**
   * A logo from an SVG in the project, given thickness.
   *
   * The flat text layer already draws a logo well when it is on the screen;
   * this is for when it has to be *in* the scene — standing on the set, lit by
   * the same lights, turning with the camera, catching a reflection.
   */
  z.strictObject({
    ...actorBase,
    ...surface,
    kind: z.literal('logo'),
    /** An .svg file under the project's media/ folder. */
    path: z
      .string()
      .regex(/^media\/[\w./-]+\.svg$/, 'a logo is an .svg under media/')
      .refine((p) => !p.includes('..'), 'a logo path stays inside media/'),
    /** How tall it stands, in world units; the width follows the artwork. */
    height: positive.max(60).default(2),
    /** How thick it is, as a fraction of its height. */
    depth: z.number().min(0).max(2).default(0.12),
    /** The rounded edge the light catches, as a fraction of the thickness. */
    bevel: z.number().min(0).max(0.5).default(0.15),
    /**
     * Use the colours in the file. Off by default: a logo in a 3D scene is
     * usually wanted in one material, and the file's own fills are flat.
     */
    original: z.boolean().default(false),
  }),
  z.strictObject({
    ...actorBase,
    kind: z.literal('graph'),
    nodes: z
      .array(
        z.strictObject({
          id: z.string().min(1).max(64),
          /** Written under the node; left out, the id is used. */
          label: z.string().max(80).optional(),
          /** Pinned here, in world units on the ground, instead of laid out. */
          at: z.tuple([z.number(), z.number()]).optional(),
          size: positive.max(10).default(0.5),
          color: hex.optional(),
        }),
      )
      .min(2)
      .max(60),
    edges: z
      .array(
        z.strictObject({
          from: z.string().min(1),
          to: z.string().min(1),
          /** Traffic runs along it, the way a `flow` does. */
          carry: z.boolean().default(false),
        }),
      )
      .max(200),
    /** How far apart the layout spreads the nodes. */
    spread: positive.max(100).default(6),
    /** The nodes, where a node does not name its own colour. */
    node: hex.default('#7fd1b9'),
    edge: hex.default('#45607a'),
    /** What runs along a carrying edge, and how fast. */
    traffic: hex.default('#e8eef6'),
    speed: z.number().min(-50).max(50).default(1.4),
    step: positive.max(50).default(1.2),
    /** How hard a node flashes as traffic reaches it: 0 leaves them steady. */
    pulse: z.number().min(0).max(3).default(1),
  }),
  z.strictObject({
    ...actorBase,
    kind: z.literal('flow'),
    /** The path it runs along, as points it is smoothed through. */
    path: z.array(vec3).min(2).max(200),
    radius: positive.max(20).default(0.12),
    /** World units a second. Negative runs the other way. */
    speed: z.number().min(-100).max(100).default(1),
    /** `dash`: discrete packets. `stream`: continuous current. */
    pattern: z.enum(['dash', 'stream']).default('dash'),
    /** How long one packet, or one band of the current, is. */
    step: positive.max(100).default(0.8),
    /** What is moving. */
    color: hex.default('#7fd1b9'),
    /** The pipe it moves through; left out, there is no pipe, only the flow. */
    pipe: hex.optional(),
    /** How strongly the moving part lights itself, so it reads on a dark set. */
    glow: z.number().min(0).max(5).default(1.5),
    /** Joins the last point back to the first: a loop, a circuit, a ring main. */
    closed: z.boolean().default(false),
  }),
  z.strictObject({
    ...actorBase,
    kind: z.literal('building'),
    label: z.string().default(''),
    color: hex.default('#e8e0cc'),
    roof: hex.default('#8c5a2e'),
  }),
  z.strictObject({ ...actorBase, kind: z.literal('car'), color: hex.default('#c8211f') }),
  z.strictObject({
    ...actorBase,
    kind: z.literal('person'),
    shirt: hex.default('#2c6fb0'),
    trousers: hex.default('#20242e'),
    skin: hex.default('#8d5a3b'),
    hair: hex.default('#1c1412'),
  }),
  z.strictObject({ ...actorBase, kind: z.literal('tree') }),
  z.strictObject({ ...actorBase, kind: z.literal('lamp') }),
  z.strictObject({
    ...actorBase,
    kind: z.literal('model'),
    /** A self-contained .glb file in the project, with any animation clips it holds. */
    path: z
      .string()
      // .glb only, and said so rather than left to a regex message: a .gltf
      // keeps its data and textures in files beside it, and a model is loaded
      // with sibling fetches forbidden, so one could never work here however
      // valid it is.
      .regex(
        /^media\/[\w./-]+\.glb$/,
        'a model is a self-contained .glb under media/ — a .gltf with its .bin and textures beside it cannot be loaded',
      )
      .refine((p) => !p.includes('..'), 'a model path stays inside media/'),
    /**
     * Material settings laid over every mesh the model brings.
     *
     * Only what is written here is changed, so a model keeps its own textures
     * and the rest of its materials: this is how a model is brought to the
     * project's colours instead of arriving exactly as it was exported.
     */
    surface: z
      .strictObject({
        color: hex.optional(),
        rough: z.number().min(0).max(1).optional(),
        metal: z.number().min(0).max(1).optional(),
        coat: z.number().min(0).max(1).optional(),
        glow: z.number().min(0).optional(),
        through: z.number().min(0).max(1).optional(),
        ior: z.number().min(1).max(2.5).optional(),
        thickness: z.number().min(0).optional(),
        sheen: z.number().min(0).max(1).optional(),
        iridescence: z.number().min(0).max(1).optional(),
        anisotropy: z.number().min(0).max(1).optional(),
      })
      .optional(),
  }),
])

/**
 * The actor kinds this build knows: the thirteen above, plus whatever a plugin
 * registers. The union is composed from this list rather than written out.
 *
 * The schema half of an actor has to be eager, because a project is read long
 * before the 3D runtime loads; only the half that builds geometry is lazy. That
 * is why defineActor registers in two places from one declaration.
 */
const ACTOR_VARIANTS: z.ZodObject[] = [...BUILT_IN_ACTORS.options]

/**
 * Registration has to finish before the first project is read: zod memoises what
 * `z.lazy` returns, so a kind added afterwards would be ignored in silence.
 * Sealing on first use makes that an error instead of a mystery.
 */
let sealed = false
export function registerActorSchema(variant: z.ZodObject) {
  if (sealed) throw new Error('actor kinds are settled once a project has been read')
  ACTOR_VARIANTS.push(variant)
}

/**
 * Typed as the built-in union: a registered kind is structurally unknown here, so
 * anything reading an actor by `kind` treats it as one of the thirteen and falls
 * through to a default. `actorCost` and the stage builder both do that already.
 */
const ActorSchema = z.lazy(() => {
  sealed = true
  return z.discriminatedUnion('kind', ACTOR_VARIANTS as never)
}) as z.ZodType<z.output<typeof BUILT_IN_ACTORS>, z.input<typeof BUILT_IN_ACTORS>>
/** Every curve the player can ease with; the names are `src/player/ease.ts`'s. */
export const EASE_NAMES = z.enum([
  'linear',
  'in',
  'out',
  'inout',
  'softOut',
  'back',
  'spring',
  'drop',
])

const Stage3dActionSchema = z.strictObject({
  /** Seconds into the block. */
  at: z.number().min(0),
  /** An actor's id, or "camera". */
  actor: z.string().min(1),
  seconds: z.number().min(0).default(0),
  /**
   * The whole easing vocabulary, not a subset of it. `back` and `spring`
   * overshoot, which is what makes an arrival read as effort rather than a
   * slide, and `drop` is the one a fall needs: distance goes with the square
   * of the time, so anything gentler reads as floating.
   */
  ease: EASE_NAMES.default('inout'),
  /** Go here over `seconds`. A person walks there, facing the way they go. */
  move: vec3.optional(),
  /** Turn to this many degrees. */
  rotate: z.number().optional(),
  /** Tilt to this many degrees: nose up and down. */
  tilt: z.number().optional(),
  /** Roll to this many degrees: a lean, or a banking turn. */
  roll: z.number().optional(),
  /**
   * Turn to face this point, in the actor's own frame — its parent's, if it has
   * one. Sets the turn and the tilt together, so a camera prop, a head or an
   * arrow points at a thing rather than at numbers worked out by hand.
   */
  look: vec3.optional(),
  /** One number for all three axes, or `[x, y, z]` to stretch it. */
  scale: z.union([positive, vec3]).optional(),
  /** Open a building's or car's door: 0 shut, 1 open. */
  open: z.number().min(0).max(1).optional(),
  show: z.boolean().optional(),
  /** Play an animation: walk, stand or dance for a person, or a clip's name in a model. */
  clip: z.string().min(1).optional(),
  /** Clip speed: 0.5 is half speed. A walk matches its move by default. */
  speed: positive.optional(),
  /** On a move: false keeps the actor facing the way it already was. */
  face: z.boolean().optional(),
  /** For the camera: what it looks at. */
  target: vec3.optional(),
  /** For the camera: how much of the world fits, or its lens angle. */
  size: positive.optional(),
  fov: positive.optional(),
})
// Limits, so a project from someone else can't hang the browser that opens it.
export const Stage3dActorsSchema = z.array(ActorSchema).max(500)

/**
 * Whether a project carries code of its own: a custom scene, or a plugin.
 *
 * The trust gate turns on this question, and both sides need the same answer —
 * the hash in trust.ts for the decision, and the editor for what it dares draw
 * before a save has been round-tripped. It lives here because it must stay free
 * of node:crypto and anything else the browser has no use for.
 */
export function carriesCode(project: { scenes: { kind: string }[]; plugins?: unknown[] }): boolean {
  return project.scenes.some((s) => s.kind === 'custom') || (project.plugins?.length ?? 0) > 0
}

/** What a plugin block hands its plugin. The plugin checks its own. */
export const PluginPropsSchema = z.record(z.string(), z.unknown())

/**
 * Blocks a project brings with it.
 *
 * The script is code, and projects get shared, so none of it runs until the user
 * trusts the project — the same gate custom scenes already pass, and the same
 * hash, so a pulled change asks again.
 */
export const ProjectPluginsSchema = z.array(
  z.strictObject({
    /** A namespaced id, as every registered name needs: `myorg/gauge`. */
    use: z.string(),
    /** The plugin API it was written against; a mismatch is refused. */
    api: z.number().int().positive(),
    /** Module source exporting a block: `export function mount(root, b, ctx)`. */
    script: z.string(),
  }),
)
export const Stage3dTimelineSchema = z.array(Stage3dActionSchema).max(5000)

/**
 * A comparison shot: these actors, these finishing places, this long.
 *
 * The picture is "Postgres pulls ahead while the others fall behind", and it is
 * the shot that does most of the persuading in a technical video. Written as
 * ordinary actions it is a dozen hand-keyed moves whose timings have to be kept
 * in step by hand; written here it is the three things that actually differ.
 *
 * It is sugar, not an engine: it expands into the same actions anyone could
 * write, so nothing about how a frame is worked out changes.
 */
export const Stage3dRaceSchema = z.strictObject({
  /** Seconds into the block. */
  at: z.number().min(0),
  seconds: positive.max(600),
  /** Which way they run. */
  axis: z.enum(['x', 'y', 'z']).default('x'),
  /**
   * Seconds between one runner setting off and the next, in the order given.
   *
   * A field leaving the line together reads as a chart; a field leaving it
   * raggedly reads as a race.
   */
  stagger: z.number().min(0).max(10).default(0.12),
  /** Degrees of lean into the run, taken up at the start and given back at the end. */
  bank: z.number().min(-45).max(45).default(6),
  /** The camera follows whoever finishes furthest along. */
  follow: z.boolean().default(false),
  runners: z
    .array(
      z.strictObject({
        actor: z.string().min(1),
        /** Where it finishes, along `axis`. */
        to: z.number(),
        /** Where it starts, if not where it already is. */
        from: z.number().optional(),
        ease: EASE_NAMES.default('out'),
        /** It drops out: falls to the ground as it slows, and tips as it goes. */
        fall: z.boolean().default(false),
      }),
    )
    .min(2)
    .max(20),
})
export const Stage3dRacesSchema = z.array(Stage3dRaceSchema).max(20)

/**
 * Bodies that fall, collide and pile up, simulated once and written down.
 *
 * Reach for this only where contact is the point — a heap collapsing,
 * dominoes, things tumbling into a bin. Almost nothing else needs it: flow
 * down a pipe is a texture offset, a race is a tween, and a fall with no
 * landing is a halved square of t. Each of those is closed form in `t`, costs
 * nothing, and needs no bake.
 *
 * The solver never runs while a frame is drawn. `kick formercial bake` runs it
 * once and writes a table of poses beside the project; the render reads that
 * table, which is why a frame stays a pure function of its time even though a
 * solver is iterative by nature.
 */
export const Stage3dPhysicsSchema = z.strictObject({
  /**
   * The actors that fall. Everything else in the scene is scenery the bodies
   * land on, so a ground plane is the `world`'s floor and a bin is a box.
   */
  bodies: z.array(z.string()).min(1).max(120),
  /**
   * How long to simulate. The bake stops here and the last pose holds, so this
   * wants to be long enough for the heap to settle: a second of stillness at
   * the end costs one sample per body, and a bake that stops mid-collapse
   * freezes it mid-air.
   */
  seconds: z.number().positive().max(30),
  /** Downward acceleration. Earth unless the point is that it is not. */
  gravity: z.number().default(-9.81),
  /** How bouncy a body is, 0 for a sack of flour and 1 for a superball. */
  bounce: z.number().min(0).max(1).default(0.1),
  /** How much bodies grip each other; 0 slides like ice. */
  friction: z.number().min(0).max(2).default(0.7),
  /**
   * Samples a second written to the table. The solver steps finer than this;
   * this is how much of it is kept. 60 is smooth at any frame rate the app
   * renders, and the poses are interpolated between samples anyway.
   */
  rate: z.number().int().min(10).max(240).default(60),
})
/**
 * Where a 3D scene's camera starts, or `"continue"` to begin where the previous
 * 3D scene's camera finished.
 *
 * The match cut already worked by hand: author this scene's camera to equal the
 * last one's end pose and use `transition: "cut"`. What was missing was the
 * affordance — the pose had to be copied by hand, and 0.01 of drift is a visible
 * jump.
 */
/**
 * One piece of music and when it plays.
 *
 * `from` and `to` are seconds from the start of the video, or the id of a
 * scene — a cue that starts on a scene stays with it when the scene before it
 * grows, which a number does not. Left out, a cue runs from the start to the
 * end.
 */
export const MusicCueSchema = z.object({
  file: z.string(),
  volume: z.number().min(0).max(2).default(0.25),
  /** How much of the bed is left while the voice talks: 0.35 is about a third. */
  duck: z.number().min(0).max(1).default(0.35),
  /** Seconds from the start of the video, or a scene's id. */
  from: z.union([z.number().min(0), z.string().min(1)]).optional(),
  /** Where it stops: seconds, or the id of the scene it plays out over. */
  to: z.union([z.number().min(0), z.string().min(1)]).optional(),
  /** Seconds it takes to come in and go out. Default: a second either side. */
  fadeIn: z.number().min(0).max(30).optional(),
  fadeOut: z.number().min(0).max(30).optional(),
})

export type MusicCue = z.output<typeof MusicCueSchema>

/** The music as a list, whichever way the project wrote it. */
export const musicList = (music: Project['music']): MusicCue[] =>
  !music ? [] : Array.isArray(music) ? music : [music]

/**
 * The same list with one cue changed, written back the way it came.
 *
 * A project that says music once keeps saying it once: an editor that turned
 * every single bed into a list of one would churn every file it touched.
 */
export const withMusic = (music: Project['music'], i: number, cue: MusicCue): Project['music'] => {
  const list = musicList(music).map((c, at) => (at === i ? cue : c))
  return Array.isArray(music) ? list : list[0]
}

export const Stage3dCameraSchema = z.strictObject({
  /** Isometric keeps things flat and parallel; perspective is like a real lens. */
  view: z.enum(['isometric', 'perspective']).default('isometric'),
  position: vec3.default([21, 21, 25]),
  target: vec3.default([0, 1, 0]),
  /** Isometric: how many world units tall the 16:9 picture is. */
  size: positive.default(15),
  /** Perspective: the lens angle at 16:9, in degrees. */
  fov: positive.default(30),
  /** How much closer to get in 9:16, where keeping the full width leaves subjects small. */
  tallZoom: positive.default(1),
})
/**
 * The camera field as a project writes it: a pose, or `"continue"`.
 *
 * Exported as one schema because the editor validates the field against it too,
 * and a field whose label offers `"continue"` while its schema refuses it is a
 * dead end the author only finds by typing it.
 */
export const Stage3dCameraFieldSchema = z.union([z.literal('continue'), Stage3dCameraSchema])
export const Stage3dWorldSchema = z.strictObject({
  light: z.enum(['day', 'night', 'studio']).default('day'),
  background: hex.default('#9cc488'),
  /** A vertical fade, top to bottom, instead of the background color. */
  gradient: z.tuple([hex, hex]).optional(),
  /** Color of a floor at height 0; leave it out for no floor. */
  floor: hex.optional(),
  exposure: positive.default(1),
  /**
   * An HDRI in the project, like `media/sky.hdr`, used as the light around
   * everything.
   *
   * Without one every light mode still gets image-based lighting from a built-in
   * room, because a PBR material with nothing around it reads black in its
   * metal and reflects nothing at all.
   */
  env: z
    .string()
    .regex(/^media\/[\w./-]+\.(hdr|exr)$/, 'an environment is a .hdr or .exr under media/')
    .refine((p) => !p.includes('..'), 'an environment path stays inside media/')
    .optional(),
  /** How far from the target shadows reach, in world units. */
  shadowReach: positive.default(24),
  /**
   * Post-processing, off unless this is written.
   *
   * Off by default because it costs a pass over the frame each, and because
   * bloom on an unlit scene is still an unlit scene: the lighting work this
   * epic did first is what makes any of these worth having.
   *
   * It also changes how the picture is antialiased. With no chain the scene is
   * drawn into the browser's own multisampled buffer; with one it goes through
   * render targets instead, which have no MSAA, so the chain ends in SMAA and
   * the renderer is already supersampled twice over.
   */
  post: z
    .strictObject({
      /** How much bright things spill into what is around them. 0 is off. */
      bloom: z.number().min(0).max(3).default(0),
      /** How bright a thing has to be before it spills at all. */
      bloomFrom: z.number().min(0).max(1).default(0.85),
      /** Film grain, which also keeps a flat gradient from banding. 0 is off. */
      grain: z.number().min(0).max(1).default(0),
      /**
       * How soft everything away from what the camera looks at goes. 0 is off.
       *
       * Focus follows the camera's own target, so it stays on the subject
       * through a move without a second set of numbers to keep in step.
       */
      depth: z.number().min(0).max(1).default(0),
    })
    .optional(),
})

/**
 * The block types this build knows. The nineteen below are built in; a plugin
 * adds its own with registerBlockSchema, and the union is composed from the list
 * rather than written out. Same shape as the actor registry above, and for the
 * same reason: nothing here should have to enumerate them.
 */
const BUILT_IN_BLOCKS = z.discriminatedUnion('type', [
  z.object({ type: z.literal('eyebrow'), at, out, only, text: z.string() }),
  z.object({
    type: z.literal('headline'),
    at,
    out,
    only,
    text: z.string(),
    accent: z.string().optional(),
  }),
  z.object({ type: z.literal('text'), at, out, only, text: z.string() }),
  z.object({
    type: z.literal('code'),
    at,
    out,
    only,
    label: z.string().optional(),
    lang: codeLang.default('ts'),
    source: z.string(),
    cps: cps.optional(),
  }),
  z.object({
    type: z.literal('editor'),
    at,
    out,
    only,
    /** The name on the tab. */
    file: z.string().default('untitled'),
    lang: codeLang.default('py'),
    source: z.string(),
    cps: cps.optional(),
    /** Lines in view. Longer code scrolls as it's typed. */
    rows: z.number().int().min(3).max(60).default(14),
    /**
     * The other files to show beside this one, already written.
     *
     * Explaining how two files relate by switching tabs asks the viewer to
     * hold the other one in their head. Beside each other, they can look.
     */
    files: CodeFilesSchema,
    /** Side by side when the frame is wide enough; false keeps the tab strip. */
    split: z.boolean().default(true),
  }),
  z.object({
    type: z.literal('array'),
    at,
    out,
    only,
    ...arrayFields,
  }),
  z.object({
    type: z.literal('stack'),
    at,
    out,
    only,
    /** What happens, in order. */
    steps: StackStepsSchema,
  }),
  z
    .object({
      type: z.literal('run'),
      at,
      out,
      only,
      /** The name on the tab. */
      file: z.string().default('untitled'),
      lang: codeLang.default('c'),
      source: z.string(),
      /** More tabs after the first, which is `file` and `source`. */
      files: RunFilesSchema,
      /** Side by side when the frame is wide enough; false keeps the tab strip. */
      split: z.boolean().default(true),
      /** Lines in view; the current line is kept in view. */
      rows: z.number().int().min(3).max(60).default(14),
      /** What shows beside the code. */
      panels: z.array(z.enum(['stack', 'output'])).default(['stack', 'output']),
      /** A row of values beside the code, moved by the steps' `array` moves. */
      values: arrayFields.values.optional(),
      /** Named places items go in and out of, like a queue or the heap. */
      boxes: z
        .array(z.strictObject({ id: z.string().min(1).max(40), label: z.string() }))
        .max(6)
        .default([]),
      steps: RunStepsSchema,
    })
    .superRefine((b, ctx) => {
      const ids = new Set(b.boxes.map((x) => x.id))
      // A box's id names its panel, so it can't share a name with another panel.
      const reserved = new Set(['code', 'stack', 'output', 'array'])
      b.boxes.forEach((x, i) => {
        if (reserved.has(x.id) || b.boxes.findIndex((y) => y.id === x.id) !== i) {
          ctx.addIssue({
            code: 'custom',
            path: ['boxes', i, 'id'],
            message: `box id "${x.id}" is reserved or repeated`,
          })
        }
      })
      const reservedParts = b.values ? ['code', 'array', ...b.panels] : ['code', ...b.panels]
      const parts = new Set([...reservedParts, ...ids])
      const tabs = [{ name: b.file, source: b.source }, ...b.files]
      tabs.forEach((tab, i) => {
        if (tabs.findIndex((t) => t.name === tab.name) !== i) {
          ctx.addIssue({
            code: 'custom',
            path: i ? ['files', i - 1, 'name'] : ['file'],
            message: `two tabs are called "${tab.name}"`,
          })
        }
      })
      let tab = 0
      b.steps.forEach((step, i) => {
        if (step.file !== undefined) {
          const found = tabs.findIndex((t) => t.name === step.file)
          if (found < 0) {
            ctx.addIssue({
              code: 'custom',
              path: ['steps', i, 'file'],
              message: `no tab "${step.file}"`,
            })
          } else tab = found
        }
        const lines = tabs[tab].source.split('\n').length
        step.focus?.forEach((f, j) => {
          if (!parts.has(f)) {
            ctx.addIssue({
              code: 'custom',
              path: ['steps', i, 'focus', j],
              message: `nothing called "${f}" to focus on`,
            })
          }
        })
        for (const key of ['add', 'take'] as const) {
          const box = step[key]?.box
          if (box !== undefined && !ids.has(box)) {
            ctx.addIssue({
              code: 'custom',
              path: ['steps', i, key, 'box'],
              message: `no box "${box}"`,
            })
          }
        }
        const move = step.array
        if (move) {
          const size = b.values?.length ?? 0
          if (!size) {
            ctx.addIssue({
              code: 'custom',
              path: ['steps', i, 'array'],
              message: 'add values for array moves to act on',
            })
          }
          for (const key of ['a', 'b'] as const) {
            const slot = move[key]
            if (size && slot !== undefined && slot >= size) {
              ctx.addIssue({
                code: 'custom',
                path: ['steps', i, 'array', key],
                message: `the values have ${size} slots`,
              })
            }
          }
          if ((move.do === 'swap' || move.do === 'shift') && move.b === undefined) {
            ctx.addIssue({
              code: 'custom',
              path: ['steps', i, 'array', 'b'],
              message: `${move.do} needs a slot b`,
            })
          }
        }
        if (step.line !== undefined && step.line > lines) {
          ctx.addIssue({
            code: 'custom',
            path: ['steps', i, 'line'],
            message: `${tabs[tab].name} has ${lines} line${lines === 1 ? '' : 's'}`,
          })
        }
      })
    }),
  z
    .object({
      type: z.literal('revise'),
      at,
      out,
      only,
      /** The name on the tab. */
      file: z.string().default('untitled'),
      lang: codeLang.default('ts'),
      /** Lines in view, so the panel keeps its size as the code grows or shrinks. */
      rows: z.number().int().min(3).max(60).default(18),
      /** Names along the bottom, filled in as the steps reach them. */
      chapters: ReviseChaptersSchema,
      steps: ReviseStepsSchema,
    })
    .superRefine((b, ctx) => {
      b.steps.forEach((step, i) => {
        if (step.chapter !== undefined && step.chapter >= b.chapters.length) {
          ctx.addIssue({
            code: 'custom',
            path: ['steps', i, 'chapter'],
            message: `there are ${b.chapters.length} chapters`,
          })
        }
        const lines = step.source.split('\n')
        if (step.ring && !lines[step.ring.line - 1]?.includes(step.ring.text)) {
          ctx.addIssue({
            code: 'custom',
            path: ['steps', i, 'ring'],
            message: `line ${step.ring.line} doesn't contain "${step.ring.text}"`,
          })
        }
      })
    }),
  z.object({
    type: z.literal('terminal'),
    at,
    out,
    only,
    label: z.string().optional(),
    source: z.string(),
    cps: cps.optional(),
  }),
  z.object({ type: z.literal('tree'), at, out, only, lines: z.array(z.string()) }),
  z.object({
    type: z.literal('stamp'),
    at,
    out,
    only,
    text: z.string(),
    tone: z.enum(['good', 'bad']),
    until: z.number().min(0).optional(),
  }),
  z.object({
    type: z.literal('cards'),
    at,
    out,
    only,
    items: z.array(z.object({ title: z.string(), sub: z.string().optional() })),
  }),
  z.object({
    type: z.literal('chips'),
    at,
    out,
    only,
    label: z.string().optional(),
    items: z.array(z.string()),
  }),
  z.object({
    type: z.literal('end'),
    at,
    out,
    only,
    wordmark: z.string(),
    tagline: z.string().optional(),
    command: z.string().optional(),
    url: z.string().optional(),
  }),
  z.object({
    type: z.literal('icon'),
    at,
    out,
    only,
    /** Height of each icon, in the same units as the scene's text. */
    size: z.number().positive().max(40).default(8),
    items: z.array(
      z.object({
        path: z
          .string()
          .regex(/^media\/[\w./-]+\.(svg|png|webp|jpe?g)$/, {
            error: 'an image under media/',
          })
          .refine((p) => !p.includes('..'), { error: 'an image under media/' }),
        label: z.string().optional(),
      }),
    ),
  }),
  z.object({
    type: z.literal('gif'),
    at,
    out,
    only,
    path: z
      .string()
      .regex(/^media\/[\w./-]+\.gif$/, { error: 'a .gif under media/' })
      .refine((p) => !p.includes('..'), { error: 'a .gif under media/' }),
    /** Height, in the same units as the scene's text. */
    size: z.number().positive().max(80).default(30),
    /** Play again from the start after the last frame; off holds the last frame. */
    loop: z.boolean().default(true),
    /** 2 plays twice as fast, 0.5 at half speed. */
    speed: z.number().positive().max(10).default(1),
    label: z.string().optional(),
  }),
  z.object({
    type: z.literal('doodle'),
    at,
    out,
    only,
    /** The drawing's own coordinates. Paths and labels are placed in them. */
    viewBox: viewBox.default('0 0 1600 720'),
    /** Show a pen drawing each line. */
    pen: z.boolean().default(true),
    /** Hand-drawn wobble on the lines; off is sharper and cheaper to render. */
    wobble: z.boolean().default(true),
    strokes: DoodleStrokesSchema,
    /** A separate drawing for 9:16: wide art is tiny in a tall frame. */
    tall: DoodleTallSchema.optional(),
    /** With no tall drawing, stack the wide one's groups for 9:16 instead of shrinking it whole. */
    reflow: z.boolean().default(true),
  }),
  z.object({
    type: z.literal('plugin'),
    at,
    out,
    only,
    /** Which of the project's own plugins draws this, by its namespaced id. */
    use: z.string(),
    /** Whatever that plugin reads; it is the plugin's job to check its own. */
    props: PluginPropsSchema.default({}),
  }),
  z.strictObject({
    type: z.literal('stage3d'),
    at,
    out,
    only,
    camera: Stage3dCameraFieldSchema.prefault({}),
    world: Stage3dWorldSchema.prefault({}),
    actors: Stage3dActorsSchema,
    timeline: Stage3dTimelineSchema.default([]),
    races: Stage3dRacesSchema.default([]),
    physics: Stage3dPhysicsSchema.optional(),
  }),
])

const BLOCK_VARIANTS: z.ZodObject[] = [...BUILT_IN_BLOCKS.options]

/**
 * Registration has to finish before the first project is read: zod memoises what
 * `z.lazy` returns, so a type added afterwards would be ignored in silence.
 * Sealing on first use makes that an error instead of a mystery.
 */
let blocksSealed = false
export function registerBlockSchema(variant: z.ZodObject) {
  if (blocksSealed) throw new Error('block types are settled once a project has been read')
  BLOCK_VARIANTS.push(variant)
}

/**
 * Typed as the built-in union: a registered type is structurally unknown here, so
 * anything reading a block by `type` treats it as one of the nineteen. The player
 * looks the definition up by name rather than switching, so that holds.
 */
const BlockSchema = z.lazy(() => {
  blocksSealed = true
  return z.discriminatedUnion('type', BLOCK_VARIANTS as never)
}) as z.ZodType<z.output<typeof BUILT_IN_BLOCKS>, z.input<typeof BUILT_IN_BLOCKS>>

/**
 * One block type's own schema, and the types there are.
 *
 * A projection of the same list the project schema is composed from, so a
 * registered type appears here without anything else being maintained. An
 * agent adding one `code` block should not have to read every block's schema
 * to find out what a `code` block needs.
 */
export const blockTypeNames = (): string[] => BLOCK_VARIANTS.map(literalOf('type'))
export const blockVariant = (type: string): z.ZodObject | undefined =>
  BLOCK_VARIANTS.find((v) => literalOf('type')(v) === type)

/** The same for the kinds of thing a 3D stage can hold. */
export const actorKindNames = (): string[] => ACTOR_VARIANTS.map(literalOf('kind'))
export const actorVariant = (kind: string): z.ZodObject | undefined =>
  ACTOR_VARIANTS.find((v) => literalOf('kind')(v) === kind)

/** The field names a variant takes, in the order the schema lists them. */
export const fieldsOf = (variant: z.ZodObject): string[] => Object.keys(variant.shape)

/**
 * The value of a variant's discriminating literal.
 *
 * Read off the schema rather than kept in a list beside it: a list is a
 * second thing to maintain, and the first registered type that forgot to
 * update it would simply be missing.
 */
function literalOf(key: string) {
  return (variant: z.ZodObject): string => {
    const field = variant.shape[key] as z.ZodLiteral<string> | undefined
    return field ? String(field.value) : ''
  }
}

export const TRANSITIONS = [
  'fade',
  'cut',
  'slide',
  'wipe',
  'zoom',
  'iris',
  'flip',
  'blinds',
] as const
export type Transition = (typeof TRANSITIONS)[number]

/**
 * Transitions a plugin has registered, beyond the eleven above. The schema checks
 * a name against this at parse time, not when the schema is built, so a config
 * loaded at boot is in place long before the first project is read — and a typo
 * is still refused rather than quietly drawn as a cut.
 */
const registered = new Set<string>()
export const registerTransitionName = (name: string) => registered.add(name)
export const isTransitionName = (name: string) =>
  (TRANSITIONS as readonly string[]).includes(name) || registered.has(name)
/** Every transition this build knows, built-in and registered. */
export const transitionNames = (): string[] => [...TRANSITIONS, ...registered]

const sceneBase = {
  // Used in file names (voice/<id>.tts.mp3), so no slashes or dots.
  id: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/, { error: 'letters, digits, - and _ only' }),
  minSeconds: z.number().min(0).default(4),
  transition: z
    .string()
    .refine(isTransitionName, { error: 'not a transition this build knows' })
    .default('fade'),
  /** How long the transition takes. Default: a length that suits its kind. */
  transitionSeconds: z.number().positive().max(5).optional(),
  caption: z.string(),
  only,
  spoken: z.string().optional(),
  voice: z.enum(['tts', 'recording']).default('tts'),
  /**
   * This scene's voice, louder or quieter, in dB.
   *
   * Every clip is already brought to one level, so this is for the times that
   * measurement is not what you wanted: a line that should land harder, or a
   * take recorded somewhere the measurement reads wrong.
   */
  gain: z.number().min(-12).max(12).default(0),
  /**
   * Sounds laid over this scene: a whoosh on its entrance, a key tick, a hit.
   *
   * `at` is measured from the scene's own start, so re-timing a scene keeps its
   * sounds attached to what they are for instead of drifting off it.
   */
  sounds: z
    .array(
      z.object({
        /** An audio file in the project, like `media/whoosh.mp3`. */
        file: z
          .string()
          // Pinned the same way as every other path in a project. Traversal is
          // already blocked twice over - the storage key refuses `..` and the
          // work folder refuses anything resolving outside itself - but a field
          // that says what it means is cheaper to reason about than one
          // defended two layers down, and this one could otherwise name any
          // file in the project and hand it to ffmpeg as audio.
          .regex(
            /^media\/[\w./-]+\.(mp3|wav|m4a|aac|ogg|opus|flac|webm)$/,
            'a sound is an audio file under media/',
          )
          .refine((p) => !p.includes('..'), 'a sound path stays inside media/'),
        /** Seconds into the scene. */
        at: z.number().min(0).default(0),
        /** Its level, 1 being the file as it is. */
        volume: z.number().min(0).max(4).default(1),
        /**
         * Where it sits across the stereo picture: -1 hard left, 1 hard right.
         *
         * A card sliding in from the right sounding like it came from the right
         * costs nothing and does most of what placement is for.
         */
        pan: z.number().min(-1).max(1).default(0),
        /**
         * An actor in this scene's 3D stage, whose place on screen sets the pan.
         *
         * A hit keyed beside a move drifts the first time the move is edited;
         * one that reads the actor cannot. When the actor isn't there — no 3D
         * block in the scene, or a name nobody used — the sound keeps the
         * `pan` it was given.
         */
        from: z.string().min(1).optional(),
      }),
    )
    .default([]),
}

const SceneSchema = z.discriminatedUnion('kind', [
  z.object({ ...sceneBase, kind: z.literal('blocks'), blocks: z.array(BlockSchema) }),
  z.object({
    ...sceneBase,
    kind: z.literal('custom'),
    html: z.string().default(''),
    css: z.string().default(''),
    script: z.string(),
  }),
])

// Theme values are written into CSS, so they're kept to plain forms: a hex
// color, a family name of letters, digits and spaces.
/**
 * Every weight a theme's CSS can ask for.
 *
 * One list, because two readers have to agree: the fonts are fetched against
 * it, and the render page awaits exactly these before it draws. A weight used
 * but missing here would be free to arrive after the first frame. It lives
 * here rather than beside the fetching, which imports node:dns and node:net
 * and so cannot be pulled into the page.
 */
export const THEME_WEIGHTS = [400, 500, 600, 700, 800]

export const FONT_FAMILY = /^[A-Za-z0-9 ]{1,60}$/
const color = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, { error: 'a hex color like #f2c14e' })
const family = z.string().regex(FONT_FAMILY, { error: 'letters, digits and spaces only' })
const ThemeSchema = z.object({
  colors: z.object({
    bg: color,
    panel: color,
    line: color,
    fg: color,
    muted: color,
    accent: color,
    good: color,
    bad: color,
  }),
  fonts: z.object({
    display: family,
    body: family,
    mono: family,
    /** Font files stored in the project, from Google Fonts or added by hand. */
    files: z
      .array(
        z.object({
          family,
          weight: z.number().int().min(1).max(1000),
          path: z.string().startsWith('media/fonts/'),
        }),
      )
      .optional(),
  }),
  logo: z.string().optional(),
})

// A rough vertex count for what a project's 3D scenes would build. Each limit above
// is fine alone, but together they could still crash the tab that opens a shared
// project, so the total has a budget. Real scenes come nowhere near it.
const STAGE3D_BUDGET = 5_000_000
export const LATHE_MAX_SAMPLES = 512
/**
 * What a logo file may contain, and what each point of it costs.
 *
 * Enforced where the file is read, in the player's logo builder, and charged
 * here at the worst case those limits allow — the two have to agree, or the
 * budget is a number that stops nothing. A point becomes a vertex on the front
 * face, one on the back, and the wall and bevel rings between them.
 */
export const LOGO_LIMITS = { bytes: 2_000_000, shapes: 400, points: 4_000 } as const
/** How the extruder is set up, shared so the charge cannot drift from it. */
export const LOGO_EXTRUDE = { curveSegments: 12, bevelSegments: 3, steps: 1 } as const
/**
 * Positions one outline point turns into.
 *
 * An extruded geometry is not indexed, so every triangle carries its own three
 * positions: two triangles per point per ring, and the rings are the depth
 * step plus a bevel ring at each end, plus the two faces. A test builds a logo
 * and checks the real count against this, because a budget worked out from a
 * guess is a budget that stops nothing.
 */
const VERTICES_PER_POINT = 6 * (LOGO_EXTRUDE.steps + 2 * LOGO_EXTRUDE.bevelSegments) + 6
/** Beads along an angle's arc, shared with the builder so the charge matches. */
export const ARC_POINTS = 24
/** Textures and canvases cost memory too, so they count as this many vertices. */
const LABEL_COST = 20_000
const STAGE_COST = 50_000
/** What one actor is charged against the stage budget, in rough vertices. */
export function actorCost(a: z.output<typeof BUILT_IN_ACTORS>) {
  if (a.kind === 'lathe') {
    const label = a.label ? LABEL_COST : 0
    return Math.min(a.profile.length * 12, LATHE_MAX_SAMPLES) * 129 + label
  }
  if (a.kind === 'road') return Math.max(2_000, Math.ceil(a.length / 4) * 24)
  // A tube around the path, plus the same again when it runs inside a pipe.
  if (a.kind === 'flow') return a.path.length * (a.pipe ? 2_400 : 1_200)
  // Nodes are spheres and edges are tubes, and the layout runs once over both.
  if (a.kind === 'graph') return a.nodes.length * 900 + a.edges.length * 1_400
  // The file is only read when the scene is built, so the charge has to be the
  // worst case the reader will accept: LOGO_LIMITS.points, each of which
  // becomes a point on the front face, one on the back, and the walls and
  // bevel rings between them.
  if (a.kind === 'logo') return LOGO_LIMITS.points * VERTICES_PER_POINT
  if (a.kind === 'vector') return 400
  // A trail's cost is not its own vertices, which are nothing: it is that
  // every point of it reads the whole stage again, every frame. Charged
  // steeply for that reason — a handful of long trails is a slideshow.
  if (a.kind === 'trail') return a.points * 2_000
  if (a.kind === 'measure') return 2_000 + (a.label ? LABEL_COST : 0)
  if (a.kind === 'angle') return ARC_POINTS * 400 + (a.label ? LABEL_COST : 0)
  if (a.kind === 'axes')
    return (
      1_000 + 3 * LABEL_COST + a.grid * a.size * 400 + (a.ticks ? 3 * Math.floor(a.size) * 400 : 0)
    )
  // Every point is a sample of the whole stage, and a speed is two of them.
  if (a.kind === 'plot') return LABEL_COST + a.points * (a.quantity === 'speed' ? 6_000 : 2_000)
  // Two triangles each, but every one is a draw-time transform and a
  // texture's worth of overdraw, so they are charged well above their
  // vertices.
  if (a.kind === 'particles') return a.count * 900
  if (a.kind === 'person') return 10_000
  if (a.kind === 'building') return 5_000 + (a.label ? LABEL_COST : 0)
  if (a.kind === 'car') return 5_000
  // A registered kind charges what it declared. Without this every plugin
  // actor paid the default whatever it built, so the budget that is supposed
  // to stop a stage nobody can draw stopped nothing for exactly the actors
  // nobody has seen.
  const declared = ACTOR_COSTS.get((a as { kind: string }).kind)
  return declared ? declared(a) : DEFAULT_ACTOR_COST
}

/** What an actor kind charges: a number, or a function of the actor. */
export type ActorCost = number | ((actor: { kind: string }) => number)
/** What a kind that declares nothing is charged. */
export const DEFAULT_ACTOR_COST = 2_000
const ACTOR_COSTS = new Map<string, (actor: { kind: string }) => number>()

/**
 * What a registered kind charges against the stage budget.
 *
 * Declared beside its schema and its builder, like everything else about a
 * kind, and read by `actorCost` above. A kind that declares nothing pays the
 * default, which is what every registered kind paid before.
 */
export function registerActorCost(kind: string, cost: ActorCost) {
  ACTOR_COSTS.set(kind, typeof cost === 'number' ? () => cost : cost)
}

/**
 * Names that ship with formercial, so `formercial/code` can be read as the `code`
 * the schema knows. Read from the built-in unions rather than listed again.
 */
let firstPartyNames: Set<string> | undefined
const builtInNames = (): Set<string> => {
  if (firstPartyNames) return firstPartyNames
  const names = new Set<string>(TRANSITIONS)
  for (const options of [BUILT_IN_BLOCKS.options, BUILT_IN_ACTORS.options])
    for (const variant of options) {
      const key = 'type' in variant.shape ? 'type' : 'kind'
      const literal = (variant.shape as Record<string, { value?: unknown }>)[key]?.value
      if (typeof literal === 'string') names.add(literal)
    }
  firstPartyNames = names
  return names
}

/**
 * Transitions this build no longer draws, and what a stored project gets instead.
 *
 * `break`, `shatter` and `crumble` shipped, so there are version-1 projects with
 * them in, and a name the union refuses stops the project opening at all — the
 * whole file, over one word in one scene. They never moved a pixel (they clipped
 * holes onto an identical background), so a fade is both what they nearly were
 * and the gentlest thing to read in their place.
 */
const RETIRED: Record<string, Transition> = {
  break: 'fade',
  shatter: 'fade',
  crumble: 'fade',
}

/**
 * Reads `formercial/code` as `code`.
 *
 * A plugin's names are scoped, and `formercial/` is reserved, so someone writing
 * a project alongside a plugin's blocks will reasonably write the first-party
 * ones the same way. Both spellings mean the same block and always will.
 *
 * Only a name the build actually knows is unwrapped: `formercial/invented` stays
 * as it is and is refused by the union, rather than being quietly turned into
 * something that does not exist either.
 */
function unwrapFirstParty(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(unwrapFirstParty)
  if (!value || typeof value !== 'object') return value
  // Built once, not per object: a stage3d scene walks hundreds of them.
  const known = builtInNames()
  const out: Record<string, unknown> = {}
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    const alias =
      (key === 'type' || key === 'kind' || key === 'transition') &&
      typeof v === 'string' &&
      v.startsWith('formercial/') &&
      known.has(v.slice('formercial/'.length))
    const retired = key === 'transition' && typeof v === 'string' ? RETIRED[v] : undefined
    out[key] = alias ? (v as string).slice('formercial/'.length) : (retired ?? unwrapFirstParty(v))
  }
  return out
}

export const ProjectSchema = z
  .object({
    version: z.literal(1),
    name: z.string().min(1),
    formats: z.array(format).min(1),
    theme: ThemeSchema,
    voice: z.object({ tts: z.string(), rate: z.string() }),
    /**
     * The music: one bed under the whole video, or a list of cues.
     *
     * One track all the way through is what makes a long lesson feel flat.
     * A list says what plays when — an intro bed, a different body bed, a
     * sting at the turn — each cue laid in at its own time with its own level
     * and its own fades. The single object is still read, and means one cue
     * over everything.
     */
    music: z.union([MusicCueSchema, z.array(MusicCueSchema).min(1).max(8)]).optional(),
    captions: z.boolean().default(true),
    /**
     * lines: a piece at a time. words: the same, with each word lit as it is
     * said — from the voice's own word times where it reports them, and from an
     * estimate of each word's length where it does not, as a recording never
     * does.
     */
    captionStyle: z.enum(['lines', 'words']).default('lines'),
    /** Seconds of picture kept after a scene's voice ends, before the next scene. */
    pauseSeconds: z.number().min(0).max(5).default(1.3),
    /**
     * A silent hold on the first frame before anything starts, in seconds.
     *
     * Platforms autoplay a video with the first moment already running, so a
     * video that starts on its opening word loses it. Held at the engine rather
     * than authored into each project, where it was applied inconsistently and
     * so could not be relied on. It also fixes the sound: every clip is delayed
     * by its scene's start, so scene one's voice used to begin on frame 0 while
     * the opening fade was still running.
     *
     * Default 0, because projects already pad this by hand and a default would
     * land on top of theirs.
     */
    leadSeconds: z.number().min(0).max(5).default(0),
    /** The same at the end: a hold on the last frame, after everything is done. */
    tailSeconds: z.number().min(0).max(5).default(0),
    /**
     * Whether cuts get the default transition sounds (#141).
     *
     * On, because the transition kind is already in the data and a project
     * should not have to be edited to be heard. A scene's own `sounds` are
     * unaffected either way: those are what the project asked for, and they
     * play whatever this says.
     */
    sfx: z.boolean().default(true),
    plugins: ProjectPluginsSchema.default([]),
    scenes: z.array(SceneSchema).min(1),
  })
  .superRefine((p, ctx) => {
    const seen = new Set<string>()
    p.scenes.forEach((s, i) => {
      if (seen.has(s.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['scenes', i, 'id'],
          message: `duplicate scene id "${s.id}"`,
        })
      }
      seen.add(s.id)
    })
    const cost = p.scenes
      .flatMap((s) => (s.kind === 'blocks' ? s.blocks : []))
      .filter((b) => b.type === 'stage3d')
      .reduce((total, b) => b.actors.reduce((sum, a) => sum + actorCost(a), total + STAGE_COST), 0)
    if (cost > STAGE3D_BUDGET) {
      ctx.addIssue({
        code: 'custom',
        path: ['scenes'],
        message: `the 3D scenes are too large to draw: about ${cost} vertices, over the limit of ${STAGE3D_BUDGET}`,
      })
    }
  })
  .transform((p) => ({
    ...p,
    scenes: p.scenes.map((s) => ({ ...s, spoken: s.spoken ?? s.caption })),
  }))

export type Project = z.output<typeof ProjectSchema>
export type Scene = Project['scenes'][number]
export type Block = z.output<typeof BlockSchema>
export type Theme = Project['theme']

export class ProjectError extends Error {
  constructor(readonly issues: z.core.$ZodIssue[]) {
    super(issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))
    this.name = 'ProjectError'
  }
}

export function parseProject(json: unknown): Project {
  const result = ProjectSchema.safeParse(unwrapFirstParty(json))
  if (!result.success) throw new ProjectError(result.error.issues)
  return result.data
}

export const DEFAULT_THEME: Theme = {
  colors: {
    bg: '#0d2226',
    panel: '#13313a',
    line: '#24505a',
    fg: '#efe9da',
    muted: '#9db4b3',
    accent: '#f2c14e',
    good: '#7fd1b9',
    bad: '#e3735e',
  },
  fonts: { display: 'Unbounded', body: 'IBM Plex Sans', mono: 'JetBrains Mono' },
}

export function starterProject(name: string, voice = 'en-US-AvaNeural'): Project {
  return parseProject({
    version: 1,
    name,
    formats: ['16:9'],
    theme: DEFAULT_THEME,
    voice: { tts: voice, rate: '-4%' },
    captions: true,
    scenes: [
      {
        id: 's1',
        kind: 'blocks',
        caption: `Meet ${name}.`,
        blocks: [{ type: 'headline', text: `Meet ${name}.`, accent: name }],
      },
    ],
  })
}
