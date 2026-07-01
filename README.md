# snapshot-trace

Runtime diagnostic recorder for any web app, designed for AI-assisted debugging.
Any code calls `emit(...)`; a ●REC button in your UI buffers the events; ■STOP
writes them as JSON to `/tmp/snapshot-trace.json` — a fixed path your coding
agent reads directly. No console-log copy-paste.

Framework-agnostic: one zero-dependency browser module + one standalone Node
listener. Works on Vite, Next, webpack, CRA, or a static page.

## Install

```bash
npm i -D snapshot-trace
```

## Setup

You need the listener running alongside your dev server. Pick one:

### Vite (recommended)

The plugin starts the listener in-process with your dev server — no second
terminal, no orphaned process — and picks the next free port if `7878` is taken,
telling the recorder where it landed:

```ts
// vite.config.ts
import { snapshotTrace } from 'snapshot-trace/vite'

export default defineConfig({
  plugins: [snapshotTrace()], // apply: 'serve' — dev only
})
```

### Any other setup

Run the listener yourself:

```jsonc
// package.json
"scripts": { "snapshot:serve": "snapshot-trace serve" }
```

```bash
npm run snapshot:serve   # second terminal
```

Then add a ●REC button (Vue/React/vanilla snippets in `templates/`, or ask your
AI — `npx snapshot-trace skill`). The button shows a live frame count while
recording (`■STOP (7)`). The recorder disables itself outside dev.

## Use

```ts
import { emit } from 'snapshot-trace'
emit('checkout:submit', { cartId, total })
```

Click ●REC → reproduce → ■STOP. The snapshot lands at `/tmp/snapshot-trace.json`.

### Recorder API

`createRecorder(options?)` returns:

| Method | Description |
|---|---|
| `start()` / `stop()` / `toggle()` | Control recording; `stop()` flushes the snapshot. |
| `isRecording()` | Whether a recording is in progress. |
| `frameCount()` | Frames buffered in the current (or just-finished) recording. |
| `subscribe(cb)` | Fires on start/stop and on every frame, so a button can show a live count. Returns an unsubscribe fn. |

`options.endpoint` defaults to the port the Vite plugin injected, else `http://localhost:7878/snapshot`.

## AI skill

```bash
npx snapshot-trace skill            # print the skill
npx snapshot-trace skill --install  # install into .claude/skills/
```

## Config

| Flag | Env | Default |
|---|---|---|
| `--port` | `SNAPSHOT_TRACE_PORT` | `7878` |
| `--out` | `SNAPSHOT_TRACE_OUT` | `/tmp/snapshot-trace.json` |

## License

MIT
