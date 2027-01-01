---
description: "The project.json schema: every field of a commercial, checked each time it loads, writable by hand or from a script."
---
# project.json

Everything about a commercial lives in its folder's `project.json`. The editor writes it, and you can write it by hand or from a script. It's checked every time it loads, and an error names the field that's wrong. The schema is `ProjectSchema` in `src/core/project.ts`.

## Example

```json
{
  "version": 1,
  "name": "@forinda/kickjs-db",
  "formats": ["16:9", "9:16", "1:1"],
  "theme": {
    "colors": {
      "bg": "#0d2226", "panel": "#13313a", "line": "#24505a", "fg": "#efe9da",
      "muted": "#9db4b3", "accent": "#f2c14e", "good": "#7fd1b9", "bad": "#e3735e"
    },
    "fonts": { "display": "Unbounded", "body": "IBM Plex Sans", "mono": "JetBrains Mono" }
  },
  "voice": { "tts": "en-US-AvaNeural", "rate": "-4%" },
  "captions": true,
  "scenes": [
    {
      "id": "one-schema",
      "kind": "blocks",
      "minSeconds": 8,
      "transition": "slide",
      "caption": "@forinda/kickjs-db puts it in one place.",
      "spoken": "KickJS D-B puts it in one place.",
      "blocks": [
        { "type": "headline", "text": "One schema. In TypeScript.", "accent": "In TypeScript." },
        { "type": "code", "at": 1.2, "lang": "ts", "label": "schema.ts", "source": "const users = table('users', {})" }
      ]
    }
  ]
}
```

## Top level

| Field | Type | Default | |
|---|---|---|---|
| `version` | `1` | required | The format version. |
| `name` | string | required | Shown in the editor and page titles. |
| `formats` | array of `"16:9"`, `"9:16"`, `"1:1"` | required, at least one | What **Render** and `--format all` make. |
| `theme` | object | required | [Theme](#theme) |
| `voice` | `{ tts, rate }` | required | Generated voice: an edge-tts voice name and rate, like `"-4%"`. |
| `music` | one cue, or a list of up to eight | none | [Music](#music) |
| `captions` | boolean | `true` | Draw captions into the picture. |
| `captionStyle` | `"lines"` or `"words"` | `"lines"` | `words` lights each word as it's said. edge-tts reports when each word is spoken; a recording reports nothing, so its words are estimated from how long each takes to say. |
| `pauseSeconds` | number, 0 to 5 | `1.3` | Picture kept after each spoken line, before the next scene. `0.3` feels tight, for shorts. |
| `sfx` | boolean | `true` | Play a sound on each cut. [Transition sounds](#transition-sounds) |
| `scenes` | array | required, at least one | [Scenes](#scenes), in order. Ids must be unique. |

## Theme

| Field | |
|---|---|
| `colors.bg`, `panel`, `line`, `fg`, `muted`, `accent`, `good`, `bad` | Hex colors (`#f2c14e`, `#fff`). They're written into CSS, so other forms are refused. |
| `fonts.display`, `body`, `mono` | Font family names: letters, digits and spaces. |
| `fonts.files` | Font files kept in the project, written when you press **Download**: `[{ "family", "weight", "path" }]`, with `path` under `media/fonts/`. |
| `logo` | Optional path under `media/`. |

A font family without files in the project falls back to what's installed on the machine.

### Named looks

Four themes ship here — **Deep teal** (the default), **Midnight**, **Paper**
and **Slate** — and a plugin can register its own in `src/themes.config.ts`.
Press one under Project &rarr; Colors and its eight colors and three families
are written into the project; the project's own font files are kept. Agents
get the same list from `list_themes`, and `create_project` takes a `theme`.

A theme is copied in, never referenced: a project stays a complete
description of itself, so nothing about a render depends on which themes the
machine that renders it happens to have.

## Music

One bed under the whole video:

```json
"music": { "file": "media/bed.mp3", "volume": 0.25 }
```

Or a list of cues — up to eight — each with its own place, level and fades.
The same track all the way through is what makes a long lesson feel flat:

```json
"music": [
  { "file": "media/intro.mp3", "to": "hook", "volume": 0.4 },
  { "file": "media/body.mp3", "from": "step1", "volume": 0.22, "fadeIn": 1.5 }
]
```

| Field | Default | |
|---|---|---|
| `file` | required | Path in the project, like `media/music.mp3`. A cue shorter than its span repeats, crossfaded at the seam. |
| `volume` | `0.25` | 0–1 |
| `duck` | `0.35` | 0–1: roughly how loud the music stays while someone speaks. |
| `from` | the start of the video | Seconds, or the id of the scene it starts on. |
| `to` | the end of the video | Seconds, or the id of the scene it plays out over. |
| `fadeIn` | see below | Seconds. |
| `fadeOut` | see below | Seconds. |

Name a scene rather than a second where you can: a cue pinned to a scene stays
with it when the scene before it grows, and a number does not. A scene that no
longer exists falls back to the start or the end of the video rather than
failing the render.

A cue that runs from the start of the video, or to the end of it, is given no
fade of its own — the whole mix is already faded in and out, and a second fade
under the first only makes the opening quieter. A cue that starts or ends in
the middle gets one, held to a third of its own length so a short sting is not
mostly fade.

Cues are mixed into one bed before the voice ducks them, so two that overlap
duck together instead of each ducking what the other just ducked, and the
deepest `duck` of the cues is the one that applies.

A cue shorter than a fifth of a second is dropped: that is a click, not music.

## Transition sounds

Every cut after the first gets a sound chosen from the scene's `transition`,
with nothing to add to the project: the transition kind already says what the
picture does, so a project written before this existed gets its sounds by being
rendered again.

Each of the eight built-in transitions has its own, drawn to match the move
rather than being one whoosh at eight pitches:

| Transition | Sound |
|---|---|
| `cut` | A short, low hit. There is no movement to follow, so there is nothing to sweep. |
| `fade` | A quiet swell with no attack at all. The gentlest of the eight. |
| `slide` | A whoosh that travels upward, like the picture. |
| `wipe` | Brighter and shorter than `slide`, for an edge that crosses faster. |
| `zoom` | A rising sweep that is still rising when it lands. |
| `iris` | A swell with a small click where the circle finishes opening. |
| `flip` | The longest, and the only one in two parts: the turn, then the landing. |
| `blinds` | Six ticks rather than a sweep, each quieter than the last. |

They are synthesised, not sampled, so there is no sound pack to ship and
nothing is licensed from anyone. The same cut sounds the same in every
re-render.

They sit well under the voice, and `fade` lowest of all. To turn them off for a
project, set `sfx: false`. A transition a plugin registered has no sound here
and is passed over in silence rather than given one that was made for something
else.

## Typing

An `editor` block ticks as it types, also with nothing to add to the project.
The keys follow the same arithmetic the picture does — the block shows
`floor(t * cps)` characters, so key `i` is heard at `i / cps` — which is why
they stay in step at any `cps` without anything being stored.

A space is duller than a letter and a newline is a heavier thunk, and each key
is seeded from its own position so a run of them sounds like a person rather
than a machine. The whole thing is one file per block, not one sound per key:
a minute of typing is over a thousand keys, and as separate entries in the
audio graph that is a filter no machine would enjoy.

It sits lower than any transition sound, since it runs continuously under
someone talking. `sfx: false` turns it off along with the rest.

A `run` block types too, but through steps and tabs rather than straight down
one source, so its keys are not `i / cps` and it stays silent for now.

A scene's own `sounds` are unaffected either way: those are what the project
asked for, and they play whatever `sfx` says.

## Scenes

Every scene has:

| Field | Type | Default | |
|---|---|---|---|
| `id` | string | required | Letters, digits, `-` and `_`, starting with a letter or digit. Used in file names. |
| `kind` | `"blocks"` or `"custom"` | required | |
| `caption` | string | required | On screen and in the `.srt`. |
| `spoken` | string | the caption | What the voice says. Whitespace only makes a silent scene. |
| `minSeconds` | number | `4` | The shortest the scene may be. |
| `transition` | `"fade"`, `"cut"`, `"slide"`, `"wipe"`, `"zoom"`, `"iris"`, `"flip"` or `"blinds"` | `"fade"` | Into this scene. `"break"`, `"shatter"` and `"crumble"` were removed; a project that names one is read as `"fade"`. |
| `transitionSeconds` | number, up to 5 | a length that suits the kind | How long the transition takes. It's part of this scene's time. |
| `voice` | `"tts"` or `"recording"` | `"tts"` | `"recording"` uses `voice/<id>.rec.webm` when it exists. A recording's dead air at each end is left out of the scene's length, and its level is brought to the same place as a generated clip's. |
| `gain` | number, -12 to 12 | `0` | This scene's voice, louder or quieter, in dB, on top of that levelling. |
| `only` | array of formats | every format | The formats this scene appears in, like `["16:9"]`. Elsewhere it takes no time and is given no voice. |
| `sounds` | array | `[]` | Sounds laid over this scene: `{ file, at, volume }`. `at` is measured from the scene's own start, so re-timing a scene keeps its sounds attached. `file` is an audio file under `media/`, like `media/whoosh.mp3`; `volume` is 1 for the file as it is, and `pan` moves it across the stereo picture, -1 hard left to 1 hard right. `from` names an actor in the scene's 3D stage and places the sound where that actor is on screen at the moment it plays, measured along the camera's own right and clipped at the edges of the frame — so a hit follows a move instead of being kept in step with it by hand. A name nobody used, or a scene with no 3D block, leaves `pan` as written. A file used several times is read once. |

A `blocks` scene adds `blocks`: an array of [blocks](/reference/blocks).

A `custom` scene adds `html`, `css` (both default `""`) and `script`, which must export `draw(t, ctx)`. See [Custom scenes](/guide/custom-scenes).

## Scene length

A scene lasts the longest of `minSeconds`, the time its blocks need plus one second, and its voice clip plus 1.3 seconds. The result is rounded up to a tenth of a second.

## One project, three shapes

A project renders to 16:9, 9:16 and 1:1 from the same scenes, reflowed by CSS
and a per-format scale. That is deliberate: two projects would mean two scene
lists, two sets of voice clips and silent drift between them.

`only` is the narrow way out, for the cases a reflow cannot cover — a
side-by-side diagram that needs the width, a stacked variant that only makes
sense tall. It is on scenes and on blocks:

```json
{ "id": "compare", "kind": "blocks", "caption": "Two files at once.", "only": ["16:9"], "blocks": [] }
{ "type": "doodle", "only": ["9:16", "1:1"], "items": [] }
```

A scene nobody shows in a format is not in that render at all: it takes no
time, it is given no voice, and the scenes after it close up around it. A
block nobody shows is never built — not hidden with CSS, which would still
load its images and run its work — and asks that format for none of the
scene's length. A scene whose every block belongs elsewhere still runs for its
own `minSeconds`: it is a scene with nothing in it, not a scene of no length.

