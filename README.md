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

## Setup (the one manual step)

Run the listener alongside your dev server:

```jsonc
// package.json
"scripts": { "snapshot:serve": "snapshot-trace serve" }
```

```bash
npm run snapshot:serve   # second terminal
```

Then add a ●REC button (Vue/React/vanilla snippets in `templates/`, or ask your
AI — `npx snapshot-trace skill`). The recorder disables itself outside dev.

## Use

```ts
import { emit } from 'snapshot-trace'
emit('checkout:submit', { cartId, total })
```

Click ●REC → reproduce → ■STOP. The snapshot lands at `/tmp/snapshot-trace.json`.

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
