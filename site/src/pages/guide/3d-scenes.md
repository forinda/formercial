---
description: "A stage3d block is a 3D scene written as data: things to place and a timeline of what they do, with no model files to find and no code to trust."
---
# 3D scenes

A `stage3d` block is a 3D scene written as data: things to place, and a timeline of what they do. There are no model files to find and no code to trust, so it's easy to reword, and easy for an [agent](/guide/agents) to write. It suits explainers, stories and stylised product shots.

Add a **Stage3d** block to a scene. It fills the whole picture, and any other blocks in the scene sit on top of it.

## A first scene

Someone walks across the street, then dances:

```json
{
  "type": "stage3d",
  "world": { "light": "day", "background": "#9cc488", "floor": "#93c07a" },
  "camera": { "view": "isometric", "target": [0, 1, 0], "size": 14 },
  "actors": [
    { "kind": "road", "id": "road", "position": [0, 0, 3] },
    { "kind": "tree", "id": "tree", "position": [5, 0, -3] },
    { "kind": "person", "id": "amina", "position": [-6, 0, 3], "scale": 1.3 }
  ],
  "timeline": [
    { "at": 0, "actor": "amina", "seconds": 4, "ease": "linear", "move": [1, 0, -1] },
    { "at": 4, "actor": "amina", "clip": "dance" }
  ]
}
```

Everything happens on the timeline, and each entry says when, to what, and what changes. A person walks to wherever you `move` them, faces the way they're going, and stands when they arrive.

The scene lasts until its last entry ends, or longer if its voice line is longer. To hold a pose or a dance, give the camera or an actor an entry that ends later.

## The light around everything

Every light mode now has image-based lighting: metals reflect, glass has a sheen, and a loaded model looks like it did in Blender rather than black and flat. Without an HDRI of your own a built-in room stands in.

Give your own with `"world": { "env": "media/sky.hdr" }` — a `.hdr` or `.exr` in the project. `studio` is lit by it alone; `day` and `night` already have a sun and a sky light balanced against each other, so they take a measured share of it rather than all of it.

## Glass, velvet and brushed metal

Beyond `color`, `rough`, `metal`, `coat` and `glow`, a surface takes `through` for glass and liquid (with `ior` and `thickness` for how it bends light), `sheen` for velvet and wool, `iridescence` for soap and oil, and `anisotropy` for brushed metal. These need something around the scene to refract and reflect, which is what the environment above is for.

A loaded model takes the same settings under its own `surface`, each one optional. Only what you write is changed, so the model keeps its textures — this is how a model arrives in the project's colours instead of exactly as it was exported.

## Carrying on from the last scene

Write `"camera": "continue"` and the scene starts with the camera exactly where the previous 3D scene left it — the same position, target, size, lens and view. With `"transition": "cut"` that reads as one continuous move across the cut, instead of two poses copied by hand that drift a hundredth apart and jump.

## Actors

| Kind | What it is | Its own fields |
|---|---|---|
| `box`, `cylinder`, `cone`, `sphere`, `disc` | Plain shapes | `size` or `radius` and `height`, plus a surface |
| `lathe` | A shape spun around its axis: bottles, cans, vases | `profile`, optional `label`, plus a surface |
| `person` | A person with real bones | `shirt`, `trousers`, `skin`, `hair` |
| `car` | A car whose wheels turn and door opens | `color` |
| `building` | A building with columns and a door. Its origin is on the ground at the door | `label`, `color`, `roof` |
| `road`, `tree`, `lamp` | Scenery | `road` has `length` and `width` |
| `flow` | Something moving along a path: traffic, requests, water, current | `path`, `radius`, `speed`, `pattern`, `step`, `color`, `pipe`, `closed` |
| `graph` | A graph laid out on the ground: services, a pipeline, a state machine | `nodes`, `edges`, `spread`, `node`, `edge`, `traffic`, `speed`, `step`, `pulse` |
| `model` | A `.glb` file in the project's `media/` folder | `path` |
| `logo` | An `.svg` in `media/`, given thickness | `path`, `height`, `depth`, `bevel`, `original`, plus a surface |
| `vector` | An arrow showing another actor's motion | `from`, `quantity`, `scale`, `max`, `color`, `width`, `lift` |
| `trail` | The path another actor has taken | `from`, `seconds`, `points`, `color`, `width`, `fade` |
| `measure` | A dimension line between two actors, with the distance on it | `from`, `to`, `unit`, `digits`, `lift`, `color`, `width`, `label` |
| `angle` | The angle at one actor between two others, as an arc in degrees | `at`, `from`, `to`, `radius`, `color`, `width`, `label` |
| `axes` | The axes, the ground grid and a tick per unit | `size`, `grid`, `ticks`, `color` |
| `plot` | A graph of an actor's motion, drawn as it happens | `from`, `quantity`, `size`, `seconds`, `top`, `points`, `color`, `label` |
| `particles` | Smoke, sparks, dust, rain, a burst | `count`, `life`, `speed`, `spread`, `direction`, `gravity`, `spawn`, `size`, `growTo`, `color`, `fade`, `glow`, `burst`, `seed` |

A surface is `color`, `rough`, `metal`, `coat` for a glossy top coat, and `glow`. Every actor also has an `id`, `position`, `rotate`, `tilt` and `roll` in degrees, `scale` and `hidden`.

`rotate` turns it, `tilt` is nose up and down, `roll` is a lean. `scale` is one number for all three axes, or `[x, y, z]` to stretch it.

Heights use `y`, so `[x, y, z]` with `y` going up. A `box` or `cylinder` is centered on its position.

### Sitting on something else

An actor with a `parent` is measured inside that actor instead of the world, so it goes where that one goes — a laptop on a desk that slides, a box on a conveyor, a logo in a hand:

```json
"actors": [
  { "kind": "box", "id": "belt", "size": [8, 0.4, 1.4], "color": "#2b2f36" },
  { "kind": "box", "id": "crate", "parent": "belt", "position": [-3, 0.5, 0], "size": [0.8, 0.8, 0.8] }
]
```

The crate's `position` is now relative to the belt, and moving the belt moves it. Write the parent once on the actor; it cannot be changed partway through a scene, because every frame has to be a pure function of its own time and a scene that re-hangs things is a scene whose frames depend on each other.

An actor cannot be its own parent, nor can two sit on each other — either is refused by name rather than drawn as nothing.

### A product

A `lathe` spins a list of `[radius, height]` points into a shape. Its `label` wraps around it, and it's drawn with the project's fonts:

```json
{
  "kind": "lathe",
  "id": "bottle",
  "color": "#4a1d07",
  "rough": 0.07,
  "coat": 1,
  "profile": [[0, 0], [0.92, 0], [1, 0.1], [1, 2.5], [0.56, 3.55], [0.4, 3.85], [0.4, 4.4], [0, 4.4]],
  "label": { "text": "SAMPLE", "sub": "A line about it", "y": 1.45, "height": 1.6 }
}
```

Use `"light": "studio"` for product shots. It's what gives glossy surfaces something to reflect.

For a product people need to recognise, use a real model file. A shape from a list of points shows the idea, not the exact product.

### Something moving through something

A `flow` draws a tube along a path and runs a pattern down it. It's the picture for traffic between services, a request going through a system, water in a channel, current in a circuit, a queue draining:

```json
{
  "kind": "flow",
  "id": "traffic",
  "path": [[-6, 1, 0], [-2, 1.6, 1], [2, 1.2, -1], [6, 1, 0]],
  "radius": 0.14,
  "speed": 2.5,
  "pattern": "dash",
  "step": 0.9,
  "color": "#7fd1b9",
  "pipe": "#2b3440"
}
```

`pattern` is `dash` for separate packets or `stream` for continuous current, and `step` is how long one packet, or one band of the current, is. `speed` is in world units a second, and a negative one runs the other way. Leave `pipe` out and there's only the flow; give it a colour and the flow runs inside a glassy tube. `closed` joins the end back to the start, for a ring or a circuit.

Two flows along the same path, one slower and thinner, read as depth rather than as two things.

Nothing in a flow actually moves — the tube stays put and the pattern on it is offset by the clock. That's why it's allowed: every frame of it depends on its own time and nothing else, so it renders the same whatever order the frames are drawn in.

## Timeline

| Field | What it does |
|---|---|
| `at` | When it starts, in seconds |
| `actor` | An actor's `id`, or `camera` |
| `seconds` | How long it takes. Leave it out for an instant change |
| `ease` | `linear`, `in`, `out`, `inout`, `softOut`, `back`, `spring` or `drop` |
| `move` | Go to this position |
| `rotate`, `tilt`, `roll` | Turn, tip or lean to this many degrees |
| `scale` | Grow to this size: one number, or `[x, y, z]` |
| `look` | Turn and tilt to face this point, in the actor's own frame |
| `open` | A building's or car's door: `0` is shut, `1` is open |
| `show` | `true` or `false` |
| `clip` | Play an animation |
| `speed` | Clip speed: `0.5` is half speed |
| `face` | `false` keeps a moving actor facing the way it was |
| `target`, `size`, `fov` | For the camera: what it looks at, and how much fits |

`back` and `spring` overshoot and come back, which is what makes an arrival read as having weight behind it rather than sliding into place. `drop` is a fall: distance goes with the square of the time.

A person's clips are `walk`, `stand` and `dance`. A walk's speed matches the move, so the feet keep pace with the ground. A clip with `seconds` stops when they're up, and one without keeps playing. A model's clips are whatever its file holds, and if you ask for one it doesn't have, the error lists the ones it does.

### Showing the motion itself

An arrow for where something is going, and a trail for where it has been. Both read the actor they watch, so neither can drift out of step with it:

```json
{ "kind": "vector", "id": "v", "from": "ball", "scale": 0.6, "lift": 0.9, "color": "#8fd694" }
{ "kind": "trail", "id": "t", "from": "ball", "seconds": 1.6, "points": 48, "width": 0.14 }
```

A `vector` sits on its actor and points along the motion, as long as the speed times `scale`, clipped at `max` so a fast actor stays legible; `lift` raises it clear of the actor's own origin. `quantity` is `velocity` by default, or `travel` for how far it has come. An actor standing still has no arrow at all rather than a cone on the floor.

A `trail` is a line of beads thinning towards the oldest end — thinning, because a line of equal dots gives no sense of which way the thing went. `seconds` is how far back it reaches and `points` how many beads make it up.

Neither keeps anything between frames: the arrow reads the timeline either side of the moment and the trail reads it at times behind the moment, so both are the same whatever order the frames are drawn in. That is also why `points` costs: each one is a sample of the whole stage.

An overlay that names an actor which isn't there is reported by `check` rather than quietly drawing nothing.

### Measuring what is happening

An arrow and a trail say *that* something moved. The rest of the kit says how
far, at what angle, from where, and what shape the motion has:

```json
{ "kind": "axes", "id": "ax", "size": 5, "grid": 1 }
{ "kind": "measure", "id": "gap", "from": "ball", "to": "post", "unit": "m", "lift": 1.2 }
{ "kind": "angle", "id": "slope", "at": "ball", "from": "post", "to": "ramp", "radius": 1.2 }
{ "kind": "plot", "id": "h", "from": "ball", "quantity": "height", "seconds": 4, "position": [0, 3.6, -5] }
```

A `measure` spans two actors with a bar and writes the distance between them
on it, in whatever `unit` the scene means by one — the number is read off the
timeline every frame, so a gap that changes is a measurement and not a caption
that was true once. `lift` raises the line clear of the two actors, `digits`
sets the decimal places, and `label: false` leaves a plain dimension line.

An `angle` draws the arc at `at` between the directions to `from` and `to`,
with its degrees beside it: the incline, the launch, the turn. Two actors in
the same place have no direction between them, so the arc simply isn't drawn
rather than filling the frame with `NaN`.

An `axes` says how big a unit is — three arms with their letters, a tick every
unit, and a ground grid of `grid` squares per unit (`0` for none). It is built
once; where the origin is does not depend on the clock.

A `plot` is the second half of a physics explanation: the ball rises and
falls, and the curve beside it says that is a parabola. It samples `quantity`
(`height`, `speed` or `travel`) from the start of the scene up to the moment
being drawn, so it draws itself as the motion runs. `seconds` is the width of
the time axis, `top` fixes the scale, and without `top` the scale grows in
round steps to fit the curve — in steps, because a scale that slides every
frame makes a still curve look like it is breathing.

All four read the stage the same way the arrow and the trail do, and keep
nothing between frames.

### A logo with thickness

The flat text layer draws a logo well when it belongs on the screen. This is for when it has to be *in* the set — lit by the same lights, turning with the camera, catching a reflection off its own bevel:

```json
{
  "kind": "logo",
  "id": "mark",
  "path": "media/logo.svg",
  "height": 3,
  "depth": 0.2,
  "bevel": 0.25,
  "color": "#cfd8e3",
  "metal": 0.7,
  "rough": 0.25
}
```

`height` is how tall it stands in world units and the width follows the artwork; `depth` and `bevel` are fractions of that height, so the same file looks right at any size. It stands on the ground, centred on the actor's position. Set `"original": true` to keep the colours in the file instead of giving the whole thing one surface.

**The file has to have its text converted to outlines.** An SVG with live `<text>` in it loads as the shapes *around* the words and nothing else — a logo with a hole in it. Rather than draw that, the scene stops and says so. In Inkscape it's Path → Object to Path; in Illustrator, Type → Create Outlines. A stroke-only drawing has nothing to give thickness to either, and says that too.

### A graph that lays itself out

Services, a cluster, a pipeline, a state machine, a dependency tree. You write what is connected to what; where each node goes is worked out:

```json
{
  "kind": "graph",
  "id": "stack",
  "spread": 7,
  "speed": 2.2,
  "nodes": [
    { "id": "web", "size": 0.7 },
    { "id": "api", "size": 0.8 },
    { "id": "db", "size": 0.9, "color": "#8fd694", "label": "Postgres" }
  ],
  "edges": [
    { "from": "web", "to": "api", "carry": true },
    { "from": "api", "to": "db", "carry": true }
  ]
}
```

Each node is a sphere with its name lying on the ground beside it — `label` if it has one, otherwise its `id`. An edge with `"carry": true` has traffic running along it, the same dashes a `flow` uses, and each node flashes as a packet lands; `pulse: 0` leaves them steady.

The layout is a spring run of fixed length from a fixed start, so the same graph lands in the same places on every machine and in every frame. It happens once, when the scene is built, never per frame. Give a node `"at": [x, z]` to pin it where you want it and let the rest arrange themselves around it — if nothing is pinned the graph is centred on the actor's own position, so moving the actor moves the graph.

Hand-placing a dozen nodes takes an afternoon, and the afternoon starts again the moment someone adds a service. This is the part of the block worth having.

### A sound that comes from where the thing is

A scene's sounds take a `pan`, and in a 3D scene an actor's name is enough:

```json
"sounds": [{ "file": "media/thud.mp3", "at": 2.4, "from": "ball" }]
```

The sound is placed where that actor is on screen at the moment it plays —
measured along the camera's own right, so a camera looking down the x axis
doesn't put everything in the middle, and clipped at the edges of the frame.
A tall frame is narrower, so the same actor sits further out in it.

It is worked out once, when the timeline is resolved, because the audio is
built before any frame is drawn. A name nobody used leaves the `pan` as
written.

### A race

"Postgres pulls ahead while the others fall behind" is the comparison shot, and the one that does most of the persuading in a technical video. Written out by hand it's a dozen moves whose timings have to be kept in step; written as a `race` it's the three things that actually differ:

```json
{
  "races": [
    {
      "at": 0.5,
      "seconds": 4,
      "follow": true,
      "runners": [
        { "actor": "pg", "to": 8 },
        { "actor": "my", "to": 3 },
        { "actor": "sq", "to": -1, "fall": true }
      ]
    }
  ]
}
```

Each runner goes to `to` along `axis` (`x` by default) and keeps its other two axes. They leave the line `stagger` seconds apart, lean `bank` degrees into the run and stand up at the finish, and anyone with `"fall": true` drops to the floor over the back half, tipping as they go. `follow` eases the camera to whoever finishes furthest along. Give a runner `from` to line the field up before it goes.

It's sugar: a race expands into the same actions you could have written in `timeline`, so nothing about how a frame is worked out changes. Use `ease` per runner — `out` by default — to say how each one spends its effort: `in` is a slow starter, `back` arrives with weight.

## Camera

| Field | Default | What it does |
|---|---|---|
| `view` | `isometric` | `isometric` keeps lines parallel, for that clean, nearly 2D look. `perspective` is like a real lens |
| `position`, `target` | `[21, 21, 25]`, `[0, 1, 0]` | Where it is, and what it looks at |
| `size` | `15` | Isometric: how many world units tall the 16:9 picture is. Smaller is closer |
| `fov` | `30` | Perspective: the lens angle at 16:9 |
| `tallZoom` | `1` | How much closer to get in 9:16 |

Other shapes keep the width of the 16:9 picture, so nothing is cut off the sides of a tall frame. That leaves subjects small, so set `tallZoom` to about `2` for TikTok, Reels and Shorts, then check that what matters is still in the picture.

## World

| Field | Default | What it does |
|---|---|---|
| `light` | `day` | `day`, `night` or `studio` |
| `background` | `#9cc488` | The color behind everything |
| `gradient` | | `[top, bottom]` colors, in place of the background |
| `floor` | | A floor color; leave it out for no floor |
| `exposure` | `1` | Overall brightness |
| `shadowReach` | `24` | How far from the target shadows reach. Keep it near the size of your scene, for sharper shadows |
| `env` | | An HDRI in the project, like `media/sky.hdr`, as the light around everything |
| `post` | | Post-processing. See below |

### Post-processing

Write `post` and the frame goes through a chain of effects on its way out. Leave it out and it doesn't — each effect costs a pass over the picture, and every one of them defaults to off, so naming one doesn't quietly turn on the others.

```json
"world": { "light": "studio", "post": { "bloom": 0.6, "depth": 0.5, "grain": 0.12 } }
```

| Field | Default | What it does |
|---|---|---|
| `bloom` | `0` | How much bright things spill into what's around them. `0.4` to `0.8` for a lit product; past `1.5` it's a dream sequence |
| `bloomFrom` | `0.85` | How bright a thing has to be before it spills at all |
| `depth` | `0` | How soft everything away from the subject goes. Focus follows the camera's own `target`, so it stays on the subject through a move |
| `grain` | `0` | Film grain. A little (`0.1`) also stops a flat gradient banding |

Bloom is worth it once the lighting is: on an unlit scene it just brightens grey. Try `"light": "studio"` with an HDRI first.

The chain changes how edges are smoothed — with it, the picture is antialiased by SMAA at the end instead of by the browser while drawing. The renderer is already supersampled twice over, so the difference is small, but it's not nothing: compare one scene both ways before applying it to a whole video.

## Real models

Upload a `.glb` to `media/`, and use it as a `model` actor. It has to be self-contained: with its textures embedded, not in separate files. Models with their own animations can play them with `clip`.

Check a model's licence before you publish. Some, like Mixamo's, can be used in your videos, but community answers say the raw files can't be shared, so don't commit them to a public repository.

## Things that fall on each other

Most motion in an explainer needs no physics. A fall with no landing is
`y = y0 - 4.9 t²`, flow down a pipe is a texture offset, and a race is a tween:
each is closed form in `t`, costs nothing, and is easier to time to a voice.

Physics earns its place when *contact* is the point — a heap collapsing,
dominoes going over, things tumbling into a bin. Add a `physics` field to the
3D block:

```json
{
  "type": "stage3d",
  "actors": [
    { "kind": "box", "id": "floor", "position": [0, -0.25, 0], "size": [14, 0.5, 14] },
    { "kind": "box", "id": "b0", "position": [0, 2, 0], "size": [0.7, 0.7, 0.7] },
    { "kind": "box", "id": "b1", "position": [0.1, 3, 0], "size": [0.7, 0.7, 0.7] }
  ],
  "physics": { "bodies": ["b0", "b1"], "seconds": 4 }
}
```

The actors named in `bodies` fall. Every other actor is scenery they land on,
so a floor or a bin is just a box you do not list. `gravity` defaults to
`-9.81`, `bounce` to `0.1`, `friction` to `0.7`, and `rate` to 60 samples a
second.

### Bake it before you render

A solver is iterative: each step depends on the one before it. The renderer
draws frames out of order and in parallel, so it cannot run one — frame 600
drawn first would not match frame 600 drawn after 599. Instead the simulation
runs once, at author time:

```bash
pnpm bake <project-dir>
```

That writes `bake/<scene-id>.json` beside the project, and the render reads it.
Run it again after changing a body, the scenery, or any physics setting — it
stamps its inputs, so a second run with nothing changed does no work. A scene
that asks for physics with no table beside it fails rather than rendering
bodies frozen in mid-air.

Pick `seconds` long enough for the pile to settle. The last pose holds after
the bake ends, so a bake that stops mid-collapse freezes it in the air.

### What it does not do

- One 3D block per scene can bake. Split the bodies across scenes if you need more.
- Everything but a sphere collides as a box, whatever it is drawn as.
- A body's own `timeline` actions are ignored while the bake covers it: the
  table is what knows where the pile ended up.
- No actor in the scene may sit on another with `parent`. A parented actor's
  position is relative to its parent, and a simulation that read it as a world
  position would drop bodies through scenery that is drawn somewhere else.
  The bake refuses the scene and names the actor; give it its own position.
- There are no joints, no motors and no soft bodies.

## Good to know

- **It's plain data.** A `stage3d` block runs no project code, so unlike a [custom scene](/guide/custom-scenes) there's nothing to trust. A `.glb` can only load itself and what's embedded in it, so a shared model can't make your machine contact anything else.
- **Renders need WebGL.** That's normally your GPU. A render fails with a message if it can't start, or if a model can't load.
- **Every frame comes from the time alone,** so the same moment always draws the same picture, in preview and in the render.
- **The look is stylised.** For photoreal shots, render in a tool like Blender. Formercial doesn't have a video block yet to bring that footage in.

## Smoke, sparks and dust

A `particles` actor is a stream of small things leaving a point. It is placed
like any other actor, so it rides along with a parent that moves.

```json
{ "kind": "particles", "id": "sparks", "position": [0, 0.7, 0],
  "count": 140, "life": 1.4, "speed": 2.2, "spread": 38,
  "gravity": -3.2, "size": 0.09, "growTo": 0.2, "color": "#ffb25a" }
```

`direction` is where the spray points and `spread` is how wide the cone opens,
in degrees: 0 is a beam, 360 goes every way. `gravity` pulls along the
vertical — negative falls, a small positive number is what makes smoke rise.
`growTo` is the size at the end of a life as a share of `size`, so smoke
swells as it climbs and a spark shrinks to nothing.

Turn `glow` off for smoke, dust and rain. On, which is the default, the
particles add their light together, which is right for sparks and fire and
turns two overlapping puffs of smoke white.

`burst` fires them all at once and lets them die, for an impact; left off,
births are staggered through one life and the stream is already running when
the scene opens.

Every particle's place is worked out from its own seed and the time, never
stepped from the frame before — the same rule as everything else here, and
what lets a render draw its frames out of order and in pieces. `seed` picks
which spray you get; the same seed is the same spray on every machine.

They are charged against the stage budget by their count, so a scene cannot
ask for more of them than a browser will draw.
