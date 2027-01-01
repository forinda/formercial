---
description: "A render makes an MP4 and an .srt subtitle file for each format, from the editor or the command line, on your own machine."
---
# Rendering

A render makes an MP4 and an `.srt` subtitle file for each format, under the project's `renders/` folder.

## From the editor

Press **Render** at the top of the editor:

1. Pick a **Driver**. Each one shows **ready**, or what it needs installed.
   Set **Frame rate** to 15 for a quick draft.
2. Press **Render**. It renders every format checked under **Project → Formats to render**.
3. Progress shows as it goes. Finished videos appear underneath, ready to play.

Renders run one at a time. More wait their turn as **queued**.

Stopping or restarting the server stops any render in progress and fails the ones waiting, so start them again afterwards. Under `pnpm dev`, a hot reload from saving or pulling a file in `src/` counts as a restart.

## From the command line

```bash
pnpm kick formercial render my-product --format all
```

See [Command line](/guide/command-line) for every option.

## What happens

1. Missing or changed voice lines are generated (when edge-tts is installed).
2. Each scene's start and length are worked out from its blocks and voice.
3. Headless Chromium opens the render page at the format's size and steps through every frame, taking a screenshot of each.
4. ffmpeg encodes the frames, places each voice clip at its scene's start, and mixes in the music.

Rendering takes roughly 2–3 times the length of the spot at 30 fps. Use `--fps 24` or `--seconds 10` for quick checks. Chromium and ffmpeg run at low priority, so other work on the machine goes first. With an NVIDIA GPU, the `chromium-nvenc` [driver](/reference/drivers) uses about half the CPU.

## Output

```
projects/my-product/renders/
  16x9-20261030-134300.mp4
  9x16-20261030-135512.mp4
  srt/
    16x9-20261030-134300.srt
    9x16-20261030-135512.srt
```

- **Video:** H.264, from x264 or, with `chromium-nvenc`, an NVIDIA GPU.
- **Audio:** AAC at 192 kbps.
- **Captions:** when on, they're drawn into the picture. The `.srt` then goes in `renders/srt/`, ready to upload. It isn't beside the video because players like VLC and mpv load a same-named `.srt` automatically, which would show the captions twice.
- **Captions follow the voice:** edge-tts reports when each word is said, so each piece of a caption shows while its words are spoken, in the picture and in the `.srt`. Turn on **Light each word as it's said** (`"captionStyle": "words"`) to light the word being spoken too. Clips voiced before this have no word times: change the line, or delete `voice/.made.json`, to voice them again.

  A scene you recorded yourself reports no word times at all: a microphone does not say when each word was spoken. Its words are placed from where the speech is instead. ffmpeg already measures the silence in a recording to trim the dead air off each end, and the same measurement says where every pause in the middle is, so the words are spread across the speech and not across the pauses. Inside one run of speech a word still takes time in proportion to its length — every word costs something to say before its letters do.

  What that fixes is the case that looked broken: a take with a two-second breath in it used to have four words said into the silence, each lit before it was spoken and every word after it early for the rest of the scene. Now nothing is lit while nobody is speaking. On a real recording with a 3.1 second pause, the first word of the second phrase moved from 2.62s, where the speaker was silent, to 4.48s, where they say it.

  It is still not forced alignment: it knows where the speech is, not what was said in it, so within a run the timing is a guess. For exact times, install an aligner.

### An aligner, for exact word times

An aligner listens to a recording and says when each word in it was spoken. It is optional, like ffmpeg and Chromium it is not an npm dependency, and nothing downloads it on your behalf. Without one a recording's words are placed from where its speech is, as above, and everything else about the render is the same.

The built-in one is [faster-whisper](https://github.com/SYSTRAN/faster-whisper):

```sh
uv venv --python 3.12 ~/.local/share/formercial-aligner/.venv
uv pip install --python ~/.local/share/formercial-aligner/.venv/bin/python faster-whisper
```

`formercial doctor` then lists it under `Aligners (optional)`. Set `FORMERCIAL_ALIGNER` to point at a different interpreter, and `FORMERCIAL_ALIGNER_MODEL` to load a model other than `base`.

The recording is decoded by ffmpeg and handed over as samples, so no second audio library has to read your formats, and the alignment happens once, beside making the spoken clips, not on every read: the word times are kept in `voice/.made.json` under a stamp of the recording and the line, exactly as a generated clip's are, and go stale the moment you re-record the take.

What is put on screen is always your script, never what the recogniser heard — its words are used only for their times, matched onto your line. A word it missed is placed between the two around it. If it recognises too little to trust, nothing is aligned and the words fall back to the speech's shape.

```
                     estimate     aligner
  sentence          0.97-1.38   0.74-1.22
  And               4.48-4.70   4.08-4.56
```
- **Subtitles without burned-in captions:** with captions off, the `.srt` sits beside the MP4, so players do load it. Each cue runs while its line is spoken.

Git ignores renders, and everything else in the default `projects/` folder except the example project. To keep your commercials in version control, point [`FORMERCIAL_PROJECTS`](/reference/configuration) at a folder in your own repository.
