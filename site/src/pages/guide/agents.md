---
description: "Formercial is an MCP server, so an agent can start a commercial from a preset, edit it, voice it and render it through the editor's own checks."
---
# Agents (MCP)

Formercial is an [MCP](https://modelcontextprotocol.io/) server, so an agent can start a commercial from a preset, edit it, voice it and render it. Tool calls run through the same checks as the editor.

## Connect

### Agents working in this repository

The repository has a `.mcp.json`, so clients that read it, like Claude Code, offer the `formercial` server when started here. Approve it when asked. The client starts the server itself, and the first start takes a minute to build the app.

### While the app is running

Start the app with `pnpm dev`, then point your client at its MCP endpoint:

```bash
claude mcp add --transport http formercial http://localhost:3000/_mcp/messages
```

Other clients take the same address. Use whatever port `pnpm dev` printed.

### Let the client start it (stdio)

```bash
claude mcp add formercial -- pnpm --dir /path/to/formercial exec kick formercial mcp
```

Or in a client's JSON config:

```json
{
  "mcpServers": {
    "formercial": {
      "command": "pnpm",
      "args": ["--dir", "/path/to/formercial", "exec", "kick", "formercial", "mcp"]
    }
  }
}
```

This runs the built app, building it first if there's no `dist/`. **Run `pnpm build` again after you update Formercial**, or the client keeps serving the old build.

## Tools

| Tool | What it does |
|---|---|
| `list_presets` | The commercials a project can start from |
| `list_themes` | Named looks: eight colors and three fonts each; `create_project` takes one as `theme` |
| `list_projects` | Every commercial in the workspace |
| `project_schema` | The JSON Schema of `project.json`, so an agent can write a valid one |
| `list_capabilities` | What this build can do: version, formats, block types, transitions, 3D actor kinds, presets and drivers |
| `list_block_types` | Every kind of block a scene can hold, with the fields each takes |
| `block_schema` | One block type's schema and a filled-in example of it |
| `list_actor_kinds` / `actor_schema` | The same for what a `stage3d` block can hold |
| `list_transitions` | Every transition a scene can be entered with |
| `preview_frame` | Draw one moment as a PNG without rendering: `at` in seconds, `scene` for a scene's middle, or `count` for a strip across the video |
| `check_project` | Whether a project would be accepted, without storing it: `{ ok, problems }`, each problem with its path, what is wrong, and the values a fixed field takes |
| `resolve_timeline` | When each scene starts, how long it runs, and how long the whole video is — without rendering it |
| `create_project` | A new commercial: `name`, and optionally a `preset` |
| `get_project` | Its `project.json`, the `version` to send back, its voice clips, and whether it's `trusted` |
| `update_project` | Replace `project.json`: `project` and `baseVersion` |
| `add_scene` / `update_scene` / `remove_scene` / `move_scene` | One scene at a time, by id |
| `add_block` / `update_block` / `remove_block` / `move_block` | One block at a time, by scene id and its place in the scene |
| `voice_project` | Generate missing or changed lines. They're sent to Microsoft's speech service. |
| `list_drivers` | Render drivers, and what each one needs |
| `list_history` | The steps a project has been through |
| `restore_revision` | Put a project back to one of those steps; the rest are kept |
| `render_project` | Queue a render: `format` (`16:9`, `9:16`, `1:1` or `all`), optional `driver` and `fps`. Returns job ids at once. |
| `get_renders` | Job progress, finished files, and the `folder` they're in |

A typical run:

1. `list_capabilities` if you are working from a remembered feature list rather than what is in front of you. A build with extra plugins has block types and actor kinds that are in no documentation you read, and an older one is missing some you are sure of; both go wrong silently otherwise.
2. `list_presets`, then `create_project` with one — and `list_themes` if the look matters, since picking a named one beats inventing eight colors.
3. `get_project`, then change it. To touch one scene or one block, use the targeted edits rather than `update_project`: re-emitting every scene to change a caption is a fresh chance to corrupt an untouched one, and it loses to anyone else who saved meanwhile. `update_project` is still the right tool for writing a whole project from an outline. Either way send the `version` you read; if someone else changed it first the write is refused and returns the `current` version, so read again and redo the edit.

   `update_scene` and `update_block` are patches: only the fields you send change. Every edit checks the **whole** project before saving, so a scene that is valid on its own but names a transition this build does not have, or a stage overlay following an actor nobody placed, is refused and nothing is written.
4. `preview_frame` to look at what you wrote. Every frame is a pure function of its time, so one moment is drawn on its own — three frames of a six-minute lesson take about three seconds, against minutes for a render. The PNGs are written into the project's `previews/` folder and the call says where. Anything the page reported comes back with them, so a scene that cannot load a picture says so rather than arriving as a blank frame.
5. `resolve_timeline` if the length matters to whoever asked — it answers in a call rather than in a render.
6. `render_project`, then poll `get_renders` until the job is `done`. Rendering takes about 2–3 times the length of the spot.

`list_block_types` then `block_schema` is the cheap path: `project_schema`
hands over every block variant, the whole 3D actor union and every theme field
at once, and an agent adding one `code` block pays for all of it. The per-type
tools are a projection of the same registries, so a block type a plugin
registers appears in them without anything else being maintained.

`check_project` catches two kinds of thing: a field of the wrong shape, where
it names the path and the values that field takes, and the mistakes a schema
cannot see — an overlay following an actor nobody placed, two actors with the
same id. Both come back as problems rather than as a refused write with a
half-written project behind it.

## What agents can't do

- **Trust code.** There's no tool for it. If an agent writes a custom scene, the write answers `trusted: false` and a `code` block naming each scene or plugin that carries code, how many lines it is, and whether it is new or changed since your last decision — so the agent can tell you plainly that what it wrote is a placeholder until you read it. `render_project` is refused meanwhile. The editor's banner shows the same list before you press **Trust and run them**, and a trust decision is tied to the code it was made about: an agent's edit to a project you already trusted needs trusting again if it changes any of that code.
- **Delete anything, or upload files.** Recordings, music, logos and fonts are added in the editor.

The agent can still spend your time and disk: it can queue renders, overwrite `project.json` and send lines to the speech service. Connect agents you'd trust with those.

## Security

The MCP endpoint follows the app's own rules: it answers only this machine, addressed as `localhost` or `127.x`, and refuses other sites. Requests that send no `Origin` header, which is what MCP clients do, aren't browser requests and are let through. There are no accounts, so any program running on your machine can call it.
