---
name: snapshot-trace
description: Add ad-hoc diagnostic events to a global recorder so the user captures them with a ●REC button and hands back a JSON file you read directly. Use when a frontend bug is reproducible but code-reading can't tell what's actually firing — instead of console.log spam, emit() to the bus and have the user record a ●REC→reproduce→■STOP cycle.
---

# snapshot-trace

A framework-agnostic runtime recorder. Any code calls `emit('event', detail)`; a ●REC button buffers events; ■STOP flushes them as JSON to `/tmp/snapshot-trace.json`, which you read directly. Prefer this over `console.log` for runtime debugging — it's structured, ordered, and needs no copy-paste.

## One-time setup (do this when the project isn't wired yet)

1. Install: `npm i -D snapshot-trace` (or pnpm/yarn equivalent).
2. Add a dev script so the listener runs during development:
   ```jsonc
   "scripts": { "snapshot:serve": "snapshot-trace serve" }
   ```
   The user runs `npm run snapshot:serve` in a second terminal alongside their dev server. (Do NOT auto-edit their existing `dev` script.)
3. Add a ●REC button in the project's framework. Pick the matching template and place it somewhere visible in dev:
   - Vue → `templates/vue.txt`
   - React → `templates/react.txt`
   - Plain DOM → `templates/vanilla.txt`

   The button just wraps `createRecorder()`; it self-disables outside dev.
4. Confirm `emit` is importable: `import { emit } from 'snapshot-trace'`.

## The debugging loop

1. Form a hypothesis about what's firing.
2. Drop `emit` calls at suspected hot spots. One line, safe anywhere:
   ```ts
   import { emit } from 'snapshot-trace'
   emit('source:phase', { /* small serializable detail */ })
   ```
   Include a stack when you need to know the caller:
   ```ts
   emit('updateThing:call', { id, stack: new Error().stack?.split('\n').slice(2, 12).join('\n') })
   ```
3. Hand off precisely:
   > Make sure `npm run snapshot:serve` is running. Hard-refresh, click ●REC, reproduce the bug, click ■STOP.
4. Read `/tmp/snapshot-trace.json` directly. Cite frames by `t` and `event`.
5. Apply the fix.
6. **Strip the `emit` hooks you added before committing:**
   ```bash
   grep -rn "emit('" src/   # find the ones you added; remove them
   ```

## Naming convention

`<source>:<phase>` so the snapshot greps cleanly: `updateTask:PUT`, `dragStart:enter`, `onSelect:fire`.

## Snapshot shape

```json
{ "ts": "<ISO>", "source": "snapshot-trace", "frameCount": 12,
  "frames": [ { "t": 0, "event": "a:b", "detail": { } } ] }
```
`t` is ms since ●REC. Frames are in insertion order.

## Red flags

- Asking the user to copy-paste console output — wrong; the file handoff exists for this.
- Auto-editing their dev-server config — never. The listener is a separate process.
- Forgetting to remove your `emit` hooks before commit.
- Hooking a path the user can't reach — verify your hook is on the reproducible path first.
