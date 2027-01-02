---
title: "Formercial"
description: "Make short product commercials from programmable scenes, on your own machine."
jsonLd:
  "@context": https://schema.org
  "@type": VideoObject
  name: A 100-second introduction to Formercial
  description: A 100-second tour of Formercial, made with Formercial itself.
  thumbnailUrl: https://forinda.github.io/formercial/formercial-intro.jpg
  contentUrl: https://forinda.github.io/formercial/formercial-intro.mp4
  uploadDate: "2026-10-31"
  duration: PT1M40S
---

# Formercial

**Short product commercials, made like code.** Put scenes together in an editor,
hear them as you edit, and render MP4s in 16:9, 9:16 and 1:1. On your own
machine, in plain files.

[Get started](/guide/getting-started) · [Configuration](/reference/configuration)

## See what it can do

<span id="intro"></span>

<video controls preload="metadata" playsinline poster="/formercial/formercial-intro.jpg" src="/formercial/formercial-intro.mp4" style="width: 100%; border-radius: 8px" aria-label="A 100-second introduction to Formercial, with captions, made with Formercial"></video>

A 100-second tour, made with Formercial itself.

## What it does

### Scenes from blocks, or from code

Headlines, code that types itself, terminals, file trees, cards and end cards,
set in a form. When those aren't enough, write the scene's HTML, CSS and a
`draw(t)` function.

### A voice that fits the scene

Generate each line with a neural voice, or record it yourself in the browser.
Scenes last as long as their lines, so nothing is cut off.

### Preview is the render

The live preview and the final render run the same player, so what you watch is
what you get, frame for frame.

### Three shapes from one project

Landscape, vertical and square from the same scenes. Blocks re-flow, busy scenes
zoom to fit, captions keep their own band.

### Plain files, scriptable

A commercial is a folder with `project.json` and its media. Write one from a
script, render it with `kick formercial`, commit it to git.

### Bring your own pipeline

Rendering, voice and word timing are all drivers. Plug in a GPU encoder, a
render farm, another speech engine or an aligner without touching the app.
See [Drivers, voices and aligners](/reference/drivers).
