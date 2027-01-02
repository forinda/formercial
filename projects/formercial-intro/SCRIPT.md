# Formercial intro — "Code that runs in a supercar"

Replaces the outdated 100-second intro. Made entirely in Formercial, so the
film is its own proof.

## The hook

> Have you ever sat down and wondered what it is like to write code that runs
> in a sports car?

Then the answer: it takes far more than code. The film walks the whole chain
that ends in one car moving.

## The chain

| # | Beat | What is on screen |
|---|------|-------------------|
| 1 | **The question** | Dark. The finished supercar, barely lit, one slow push. The line lands. |
| 2 | **The lab** | The cast at the bench: raw materials, a rolling ball on the rail, a measurement being taken. This is where a component starts. |
| 3 | **The parts** | Components resolve out of the measurements — shapes forming, tolerances, a part taking its final form. |
| 4 | **The factory** | Parts come together. Repetition, assembly, the body arriving. |
| 5 | **The test track** | The car runs. Telemetry is drawn live off the real motion with `plot`: speed, travel, load. |
| 6 | **The software** | The editor block. Real code, scrolling — the control loop that reads those same numbers. |
| 7 | **It all lands** | Code, parts, lab and factory converge; the car launches. Payoff on the hook. |

## The cast

Five CC0 characters, all in the lab, working together.

| Role | File | Note |
|------|------|------|
| Chief scientist | `media/person-4.glb` | Professor, suit and book. Leads the bench. |
| Note-taker | `media/person-2.glb` | Lab coat, clipboard. |
| Bench scientist | `media/person-3.glb` | Lab coat, flask. |
| Junior | `media/person-1.glb` | Chibi, goggles. Kept shorter. |
| Tinkerer | `media/person-5.glb` | Mad-scientist silhouette, tool belt. |

Mixed proportions are deliberate: the chibi two are scaled to about 1.5 m so
they read as characters rather than giants.

## Assets

Everything lives under this project and every path in `project.json` is
relative to it.

| File | Role | Source |
|------|------|--------|
| `media/gray-sports-car.glb` | Hero car | CC0 |
| `media/yellow-sports-car.glb` | Second car | CC0 |
| `media/gt-race-car.glb` | Track car | CC0 |
| `media/person-1..5.glb` | The cast | CC0 |
| `media/bench.glb` | Lab bench and rail | Modelled here in Blender |
| `media/desk.glb`, `media/lamp.glb` | Dressing | CC0 Poly Haven |
| `media/studio.hdr` | Lighting | CC0 Poly Haven |

Every downloaded `.glb` is round-tripped through Blender before use: the
untouched files crash the renderer with `write EPIPE` about 24 frames in.

## Look

Taken from studio car photography: near-black surround, long soft strip
highlights along the body, low camera, saturated hero colour. Clearcoat stays
well under 1.0 — at 1.0 it mirrors the HDRI and blows to white.

## Anti-goals

- No realistic human face in close-up.
- No stock-footage look; every frame is Formercial's own renderer.
- No narration over visuals that do not back it up.

## Open

- Model textures render white (renderer bug). `surface` overrides are the
  workaround until it is fixed.
