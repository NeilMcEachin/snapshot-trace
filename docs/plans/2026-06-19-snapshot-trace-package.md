# snapshot-trace Package Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `snapshot-trace`, a framework-agnostic npm package that gives any web repo a runtime diagnostic recorder whose output a coding agent reads directly from a fixed file.

**Architecture:** Three independent units — a zero-dependency browser recorder core (`emit` + `createRecorder`, exposing `subscribe()`-based reactivity so no framework is imported), a standalone Node stdlib listener that writes posted JSON to a fixed path, and a tiny CLI exposing `serve` + `skill`. Nothing is vendored into consumers; they `import` the core and `npx` the bin. The AI assistant finishes per-repo wiring (REC button, dev script) via a shipped skill.

**Tech Stack:** TypeScript, Node ≥18 (stdlib `http`/`fs`), tsup (dual ESM/CJS build + d.ts), vitest. No runtime dependencies.

## Global Constraints

- Package name: `snapshot-trace`. Global bus: `window.__snapshotTraceBus`. Default endpoint: `http://localhost:7878/snapshot`. Default out path: `/tmp/snapshot-trace.json`. Snapshot `source` field: `"snapshot-trace"`.
- Zero runtime dependencies. Dev deps only: `tsup`, `typescript`, `vitest`, `@types/node`.
- `recorder.ts` imports nothing (no `vue`, no `react`, no node built-ins). `server.mjs` + `cli.mjs` use only Node stdlib.
- Frame shape: `{ t: number; event: string; detail: unknown }` (`t` = ms since `start()`). Snapshot JSON: `{ ts, source, frameCount, frames }`.
- Safe-degrade: recorder no-ops when disabled or not recording; `stop()` swallows a refused POST; enabled auto-detects dev via the four-branch order in the spec.
- `"type": "module"` package. Server binds `127.0.0.1` only. CORS wildcard is acceptable (dev-only, localhost).
- No auto-patching of consumer configs anywhere.
- TDD: every code task writes a failing test first. Frequent commits. Absolute paths in all commands; never `cd` — use `git -C` and `pnpm --prefix`/`npm --prefix`.

---

## File Structure

```
snapshot-trace/
├── src/
│   ├── recorder.ts        # emit + createRecorder (package main export)
│   ├── server.mjs         # listener: POST /snapshot → write file
│   └── cli.mjs            # arg parse → serve | skill [--install]
├── skill/SKILL.md         # printed/installed by `skill`
├── templates/{vue,react,vanilla}.txt   # REC button snippets
├── test/
│   ├── recorder.test.ts
│   └── server.test.ts
├── package.json
├── tsconfig.json
├── tsup.config.ts
├── README.md
├── LICENSE
└── .gitignore
```

---

## Task 1: Project scaffold (package.json, tsconfig, tsup, gitignore)

**Files:**
- Create: `/Users/nach/Projects/snapshot-trace/package.json`
- Create: `/Users/nach/Projects/snapshot-trace/tsconfig.json`
- Create: `/Users/nach/Projects/snapshot-trace/tsup.config.ts`
- Create: `/Users/nach/Projects/snapshot-trace/.gitignore`

**Interfaces:**
- Produces: an installable workspace where `npm test` runs vitest and `npm run build` runs tsup. Build emits `dist/recorder.js` (ESM), `dist/recorder.cjs` (CJS), `dist/recorder.d.ts`, `dist/cli.mjs`, `dist/server.mjs`.

- [ ] **Step 1: Write `.gitignore`**

```
node_modules/
dist/
*.log
.DS_Store
```

- [ ] **Step 2: Write `package.json`**

```json
{
  "name": "snapshot-trace",
  "version": "0.1.0",
  "description": "Framework-agnostic runtime diagnostic recorder whose output a coding agent reads directly.",
  "type": "module",
  "license": "MIT",
  "bin": { "snapshot-trace": "./dist/cli.mjs" },
  "main": "./dist/recorder.cjs",
  "module": "./dist/recorder.js",
  "types": "./dist/recorder.d.ts",
  "exports": {
    ".": {
      "types": "./dist/recorder.d.ts",
      "import": "./dist/recorder.js",
      "require": "./dist/recorder.cjs"
    }
  },
  "files": ["dist", "skill", "templates", "README.md", "LICENSE"],
  "scripts": {
    "build": "tsup",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "engines": { "node": ">=18" },
  "devDependencies": {
    "@types/node": "^20.0.0",
    "tsup": "^8.0.0",
    "typescript": "^5.4.0",
    "vitest": "^1.6.0"
  }
}
```

- [ ] **Step 3: Write `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2021",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2021", "DOM"],
    "strict": true,
    "declaration": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "types": ["node"],
    "outDir": "dist"
  },
  "include": ["src", "test"]
}
```

- [ ] **Step 4: Write `tsup.config.ts`**

`server.mjs` and `cli.mjs` are already runnable Node ESM; copy them to `dist/` unchanged (preserving the shebang) and build only `recorder.ts`.

```ts
import { defineConfig } from 'tsup'
import { copyFileSync, mkdirSync } from 'node:fs'

export default defineConfig({
  entry: { recorder: 'src/recorder.ts' },
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  outDir: 'dist',
  onSuccess: async () => {
    mkdirSync('dist', { recursive: true })
    copyFileSync('src/server.mjs', 'dist/server.mjs')
    copyFileSync('src/cli.mjs', 'dist/cli.mjs')
  },
})
```

- [ ] **Step 5: Install dependencies**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace install`
Expected: lockfile created, `node_modules/` populated, no errors.

- [ ] **Step 6: Verify the test runner is wired**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace test`
Expected: vitest runs and reports "No test files found" (exit 0 or the no-tests message) — confirms the harness works before any tests exist.

- [ ] **Step 7: Commit**

```bash
git -C /Users/nach/Projects/snapshot-trace add package.json tsconfig.json tsup.config.ts .gitignore package-lock.json
git -C /Users/nach/Projects/snapshot-trace commit -m "chore: scaffold snapshot-trace package"
```

---

## Task 2: Recorder core — `emit` + bus + frame buffering

**Files:**
- Create: `/Users/nach/Projects/snapshot-trace/src/recorder.ts`
- Test: `/Users/nach/Projects/snapshot-trace/test/recorder.test.ts`

**Interfaces:**
- Produces:
  - `emit(event: string, detail?: unknown): void` — pushes a frame onto the active recording via `window.__snapshotTraceBus`.
  - `createRecorder(options?: { endpoint?: string; enabled?: boolean }): Recorder`
  - `type Recorder = { start(): void; stop(): Promise<void>; toggle(): void; isRecording(): boolean; subscribe(cb: () => void): () => void }`
  - `type Frame = { t: number; event: string; detail: unknown }`
  - Bus type on window: `(event: string, detail: unknown) => void` at `window.__snapshotTraceBus`.

This task implements `emit`, the bus install, buffering, and `start`/`toggle`/`isRecording`/`subscribe`. `stop()` (POST + degrade) and enabled-detection land in Tasks 3–4; for now `stop()` just flips state and resolves, and `enabled` defaults to `true`.

- [ ] **Step 1: Write the failing test**

```ts
// test/recorder.test.ts
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { emit, createRecorder } from '../src/recorder'

// jsdom-free: provide a minimal window
beforeEach(() => {
  ;(globalThis as any).window = globalThis as any
  delete (globalThis as any).__snapshotTraceBus
})

describe('emit + recording', () => {
  it('no-ops when not recording', () => {
    expect(() => emit('a:b', { x: 1 })).not.toThrow()
  })

  it('buffers frames while recording with monotonic t', async () => {
    const r = createRecorder({ enabled: true })
    r.start()
    emit('first:phase', { n: 1 })
    emit('second:phase', { n: 2 })
    expect(r.isRecording()).toBe(true)
    // stop resolves; frames captured (we assert via the POST body in Task 3,
    // here assert count via a test-only getter is avoided — instead spy fetch)
    ;(globalThis as any).fetch = vi.fn().mockResolvedValue({ ok: true })
    await r.stop()
    const body = JSON.parse((globalThis as any).fetch.mock.calls[0][1].body)
    expect(body.frames.map((f: any) => f.event)).toEqual(['first:phase', 'second:phase'])
    expect(body.frames[0].t).toBeLessThanOrEqual(body.frames[1].t)
    expect(body.source).toBe('snapshot-trace')
  })

  it('subscribe fires on start/stop', async () => {
    const r = createRecorder({ enabled: true })
    const cb = vi.fn()
    r.subscribe(cb)
    r.start()
    expect(cb).toHaveBeenCalledTimes(1)
    ;(globalThis as any).fetch = vi.fn().mockResolvedValue({ ok: true })
    await r.stop()
    expect(cb).toHaveBeenCalledTimes(2)
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace test`
Expected: FAIL — `createRecorder`/`emit` not exported.

- [ ] **Step 3: Implement the core**

```ts
// src/recorder.ts
export type Frame = { t: number; event: string; detail: unknown }

export type Recorder = {
  start(): void
  stop(): Promise<void>
  toggle(): void
  isRecording(): boolean
  subscribe(cb: () => void): () => void
}

type Bus = (event: string, detail: unknown) => void

interface BusWindow {
  __snapshotTraceBus?: Bus
  location?: { hostname?: string }
}

function win(): BusWindow | undefined {
  return typeof window !== 'undefined' ? (window as unknown as BusWindow) : undefined
}

/** Drop anywhere in app code. No-ops unless a recorder is active and recording. */
export function emit(event: string, detail?: unknown): void {
  win()?.__snapshotTraceBus?.(event, detail)
}

export function createRecorder(options: { endpoint?: string; enabled?: boolean } = {}): Recorder {
  const endpoint = options.endpoint ?? 'http://localhost:7878/snapshot'
  const enabled = resolveEnabled(options.enabled)

  let recording = false
  let frames: Frame[] = []
  let startTs = 0
  let bus: Bus | null = null
  let reclaim: ReturnType<typeof setInterval> | null = null
  const subs = new Set<() => void>()
  const notify = () => subs.forEach((c) => c())

  function installBus() {
    bus = (event, detail) => {
      if (!recording) return
      frames.push({ t: Date.now() - startTs, event, detail })
    }
    const w = win()
    if (w) w.__snapshotTraceBus = bus
  }

  function start() {
    if (!enabled || recording) return
    frames = []
    startTs = Date.now()
    recording = true
    installBus()
    reclaim = setInterval(() => {
      if (win()?.__snapshotTraceBus !== bus) installBus()
    }, 500)
    notify()
  }

  async function stop() {
    if (!recording) return
    recording = false
    if (reclaim) { clearInterval(reclaim); reclaim = null }
    const snapshot = {
      ts: new Date().toISOString(),
      source: 'snapshot-trace',
      frameCount: frames.length,
      frames,
    }
    const payload = JSON.stringify(snapshot, null, 2)
    await flush(endpoint, payload)
    notify()
  }

  function toggle() { recording ? void stop() : start() }

  return {
    start,
    stop,
    toggle,
    isRecording: () => recording,
    subscribe(cb) { subs.add(cb); return () => subs.delete(cb) },
  }
}

// Placeholder; fully implemented in Task 3.
async function flush(endpoint: string, payload: string): Promise<void> {
  await fetch(endpoint, { method: 'POST', body: payload })
}

// Placeholder; fully implemented in Task 4.
function resolveEnabled(explicit?: boolean): boolean {
  return explicit ?? true
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace test`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git -C /Users/nach/Projects/snapshot-trace add src/recorder.ts test/recorder.test.ts
git -C /Users/nach/Projects/snapshot-trace commit -m "feat: recorder core (emit, bus, buffering, subscribe)"
```

---

## Task 3: `stop()` flush — POST + swallow-when-down + clipboard

**Files:**
- Modify: `/Users/nach/Projects/snapshot-trace/src/recorder.ts` (replace the `flush` placeholder)
- Test: `/Users/nach/Projects/snapshot-trace/test/recorder.test.ts` (add cases)

**Interfaces:**
- Consumes: `createRecorder`, `emit` from Task 2.
- Produces: `flush(endpoint, payload)` that POSTs, swallows network errors, and best-effort clipboard-writes.

- [ ] **Step 1: Write the failing tests (append to existing describe block)**

```ts
describe('stop() flush', () => {
  beforeEach(() => {
    ;(globalThis as any).window = globalThis as any
    delete (globalThis as any).__snapshotTraceBus
  })

  it('does not throw when the listener is down (connection refused)', async () => {
    ;(globalThis as any).fetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'))
    const r = createRecorder({ enabled: true })
    r.start()
    emit('x:y', {})
    await expect(r.stop()).resolves.toBeUndefined()
  })

  it('writes the payload to clipboard when available', async () => {
    ;(globalThis as any).fetch = vi.fn().mockResolvedValue({ ok: true })
    const writeText = vi.fn().mockResolvedValue(undefined)
    ;(globalThis as any).navigator = { clipboard: { writeText } }
    const r = createRecorder({ enabled: true })
    r.start()
    await r.stop()
    expect(writeText).toHaveBeenCalledOnce()
  })
})
```

- [ ] **Step 2: Run to verify fail**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace test`
Expected: FAIL — the refused-POST case rejects (unhandled) and clipboard isn't written.

- [ ] **Step 3: Replace the `flush` placeholder**

```ts
async function flush(endpoint: string, payload: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    navigator.clipboard.writeText(payload).catch(() => {})
  }
  try {
    await fetch(endpoint, { method: 'POST', body: payload })
  } catch {
    // Listener not running (prod build / forgot to start it) — degrade silently.
  }
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace test`
Expected: PASS (all recorder tests).

- [ ] **Step 5: Commit**

```bash
git -C /Users/nach/Projects/snapshot-trace add src/recorder.ts test/recorder.test.ts
git -C /Users/nach/Projects/snapshot-trace commit -m "feat: stop() flush swallows refused POST + clipboard fallback"
```

---

## Task 4: `resolveEnabled` — four-branch dev auto-detection

**Files:**
- Modify: `/Users/nach/Projects/snapshot-trace/src/recorder.ts` (replace `resolveEnabled`)
- Test: `/Users/nach/Projects/snapshot-trace/test/recorder.test.ts` (add cases)

**Interfaces:**
- Produces: `resolveEnabled(explicit?)` with order: explicit → `import.meta.env.DEV` → `process.env.NODE_ENV !== 'production'` → localhost hostname → false.

Note: `import.meta.env` is referenced defensively (it only exists under bundlers like Vite). Read it through a try/catch helper so plain Node/CJS doesn't throw.

- [ ] **Step 1: Write the failing tests**

```ts
describe('resolveEnabled (via createRecorder gating)', () => {
  const origEnv = process.env.NODE_ENV
  beforeEach(() => {
    ;(globalThis as any).window = globalThis as any
    delete (globalThis as any).__snapshotTraceBus
    ;(globalThis as any).fetch = vi.fn().mockResolvedValue({ ok: true })
  })
  afterEach(() => { process.env.NODE_ENV = origEnv })

  it('explicit enabled:false makes start a no-op', async () => {
    const r = createRecorder({ enabled: false })
    r.start()
    expect(r.isRecording()).toBe(false)
    emit('a:b', {})
    await r.stop()
    expect((globalThis as any).fetch).not.toHaveBeenCalled()
  })

  it('disabled when NODE_ENV=production and no import.meta.env and non-localhost', () => {
    process.env.NODE_ENV = 'production'
    ;(globalThis as any).window.location = { hostname: 'example.com' }
    const r = createRecorder()
    r.start()
    expect(r.isRecording()).toBe(false)
  })

  it('enabled on localhost when no env signal resolves', () => {
    delete process.env.NODE_ENV
    ;(globalThis as any).window.location = { hostname: 'localhost' }
    const r = createRecorder()
    r.start()
    expect(r.isRecording()).toBe(true)
  })
})
```

Add `afterEach` to the existing imports: `import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'`.

- [ ] **Step 2: Run to verify fail**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace test`
Expected: FAIL — current `resolveEnabled` always returns `true`, so the production/non-localhost case records.

- [ ] **Step 3: Replace `resolveEnabled`**

```ts
function viteDev(): boolean | undefined {
  try {
    // import.meta.env only exists under bundlers; guard for plain Node.
    const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env
    return env ? Boolean(env.DEV) : undefined
  } catch {
    return undefined
  }
}

function resolveEnabled(explicit?: boolean): boolean {
  if (typeof explicit === 'boolean') return explicit
  const vd = viteDev()
  if (typeof vd === 'boolean') return vd
  if (typeof process !== 'undefined' && process.env && process.env.NODE_ENV) {
    return process.env.NODE_ENV !== 'production'
  }
  const host = win()?.location?.hostname
  return host === 'localhost' || host === '127.0.0.1'
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace test`
Expected: PASS (all recorder tests).

- [ ] **Step 5: Verify the build produces declarations**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace run build`
Expected: `dist/recorder.js`, `dist/recorder.cjs`, `dist/recorder.d.ts` exist, no errors.

- [ ] **Step 6: Commit**

```bash
git -C /Users/nach/Projects/snapshot-trace add src/recorder.ts test/recorder.test.ts
git -C /Users/nach/Projects/snapshot-trace commit -m "feat: four-branch dev auto-detection for enabled"
```

---

## Task 5: Listener server (`server.mjs`)

**Files:**
- Create: `/Users/nach/Projects/snapshot-trace/src/server.mjs`
- Test: `/Users/nach/Projects/snapshot-trace/test/server.test.ts`

**Interfaces:**
- Produces: `createServer({ port, out }): http.Server` (exported) that handles `POST /snapshot` (write body → `{ ok, path, bytes }`), `OPTIONS /snapshot` (CORS preflight, 204), other → 404/405. Also a `startFromArgv(argv)` helper used by the CLI. Binds `127.0.0.1`.

- [ ] **Step 1: Write the failing test**

```ts
// test/server.test.ts
import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync, rmSync } from 'node:fs'
import { createServer } from '../src/server.mjs'

const OUT = '/tmp/snapshot-trace.test.json'
let server: any

afterEach(() => {
  server?.close()
  try { rmSync(OUT) } catch {}
})

async function listen() {
  server = createServer({ port: 0, out: OUT })
  await new Promise<void>((res) => server.listen(0, '127.0.0.1', res))
  return (server.address() as any).port as number
}

describe('listener', () => {
  it('POST /snapshot writes body and reports bytes', async () => {
    const port = await listen()
    const body = JSON.stringify({ frames: [{ t: 1, event: 'x', detail: {} }] })
    const r = await fetch(`http://127.0.0.1:${port}/snapshot`, { method: 'POST', body })
    const json = await r.json()
    expect(json.ok).toBe(true)
    expect(json.bytes).toBe(Buffer.byteLength(body))
    expect(readFileSync(OUT, 'utf8')).toBe(body)
  })

  it('OPTIONS /snapshot returns CORS headers', async () => {
    const port = await listen()
    const r = await fetch(`http://127.0.0.1:${port}/snapshot`, { method: 'OPTIONS' })
    expect(r.status).toBe(204)
    expect(r.headers.get('access-control-allow-origin')).toBe('*')
  })

  it('GET /snapshot is 405; unknown path is 404', async () => {
    const port = await listen()
    expect((await fetch(`http://127.0.0.1:${port}/snapshot`)).status).toBe(405)
    expect((await fetch(`http://127.0.0.1:${port}/nope`)).status).toBe(404)
  })
})
```

- [ ] **Step 2: Run to verify fail**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace test`
Expected: FAIL — `src/server.mjs` missing.

- [ ] **Step 3: Implement the server**

```js
// src/server.mjs
import { createServer as httpCreate } from 'node:http'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

export function createServer({ port = 7878, out = '/tmp/snapshot-trace.json' } = {}) {
  const server = httpCreate((req, res) => {
    if (req.url !== '/snapshot') {
      res.writeHead(404, CORS).end('not found')
      return
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS).end()
      return
    }
    if (req.method !== 'POST') {
      res.writeHead(405, CORS).end('POST only')
      return
    }
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      try {
        const body = Buffer.concat(chunks).toString('utf8')
        mkdirSync(dirname(out), { recursive: true })
        writeFileSync(out, body, 'utf8')
        res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true, path: out, bytes: Buffer.byteLength(body) }))
      } catch (err) {
        res.writeHead(500, CORS).end(String(err))
      }
    })
  })
  server._port = port
  return server
}

export function startFromArgv(argv) {
  const opts = parseArgs(argv)
  const port = opts.port ?? Number(process.env.SNAPSHOT_TRACE_PORT) || 7878
  const out = opts.out ?? process.env.SNAPSHOT_TRACE_OUT ?? '/tmp/snapshot-trace.json'
  const server = createServer({ port, out })
  server.listen(port, '127.0.0.1', () => {
    process.stdout.write(
      `snapshot-trace listening on http://localhost:${port}\n` +
      `  writing snapshots to ${out}\n`,
    )
  })
  return server
}

export function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port') out.port = Number(argv[++i])
    else if (argv[i] === '--out') out.out = argv[++i]
  }
  return out
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace test`
Expected: PASS (all server + recorder tests).

- [ ] **Step 5: Commit**

```bash
git -C /Users/nach/Projects/snapshot-trace add src/server.mjs test/server.test.ts
git -C /Users/nach/Projects/snapshot-trace commit -m "feat: standalone listener server (POST /snapshot, CORS, overrides)"
```

---

## Task 6: CLI (`cli.mjs`) — `serve` + `skill [--install]`

**Files:**
- Create: `/Users/nach/Projects/snapshot-trace/src/cli.mjs`
- Create: `/Users/nach/Projects/snapshot-trace/skill/SKILL.md` (stub now; filled in Task 7)
- Test: `/Users/nach/Projects/snapshot-trace/test/cli.test.ts`

**Interfaces:**
- Consumes: `startFromArgv` from `server.mjs`.
- Produces: an executable `cli.mjs` with a `run(argv): Promise<number>` exported for testing, plus a shebang entry that calls it. `skill` prints `SKILL.md`; `skill --install` writes it to `./.claude/skills/snapshot-trace/SKILL.md`.

- [ ] **Step 1: Create a `SKILL.md` stub** (real content in Task 7)

```markdown
# snapshot-trace (stub)
Replaced in Task 7.
```

- [ ] **Step 2: Write the failing test**

```ts
// test/cli.test.ts
import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, rmSync, readFileSync } from 'node:fs'
import { run } from '../src/cli.mjs'

const INSTALLED = '.claude/skills/snapshot-trace/SKILL.md'

afterEach(() => {
  try { rmSync('.claude', { recursive: true, force: true }) } catch {}
})

describe('cli', () => {
  it('skill prints SKILL.md to stdout', async () => {
    let out = ''
    const orig = process.stdout.write.bind(process.stdout)
    ;(process.stdout as any).write = (s: string) => { out += s; return true }
    const code = await run(['skill'])
    ;(process.stdout as any).write = orig
    expect(code).toBe(0)
    expect(out).toContain('snapshot-trace')
  })

  it('skill --install writes the file into .claude/skills', async () => {
    const code = await run(['skill', '--install'])
    expect(code).toBe(0)
    expect(existsSync(INSTALLED)).toBe(true)
    expect(readFileSync(INSTALLED, 'utf8').length).toBeGreaterThan(0)
  })

  it('unknown command returns non-zero', async () => {
    expect(await run(['frobnicate'])).not.toBe(0)
  })
})
```

- [ ] **Step 3: Implement the CLI**

```js
#!/usr/bin/env node
// src/cli.mjs
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { startFromArgv } from './server.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
// In dist/, SKILL.md sits at ../skill/SKILL.md relative to the bin; in src/ too.
function skillPath() {
  return join(HERE, '..', 'skill', 'SKILL.md')
}

export async function run(argv) {
  const [cmd, ...rest] = argv
  if (cmd === 'serve') {
    startFromArgv(rest)
    return 0
  }
  if (cmd === 'skill') {
    const text = readFileSync(skillPath(), 'utf8')
    if (rest.includes('--install')) {
      const dest = join(process.cwd(), '.claude', 'skills', 'snapshot-trace', 'SKILL.md')
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, text, 'utf8')
      process.stdout.write(`installed skill to ${dest}\n`)
    } else {
      process.stdout.write(text)
    }
    return 0
  }
  process.stderr.write(
    'usage: snapshot-trace <serve|skill> [options]\n' +
    '  serve [--port N] [--out PATH]\n' +
    '  skill [--install]\n',
  )
  return 1
}

// Only auto-run when invoked directly (not when imported by tests).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  run(process.argv.slice(2)).then((code) => { if (code) process.exit(code) })
}
```

Note: the dist build copies `cli.mjs` to `dist/cli.mjs`, so `../skill/SKILL.md` resolves against the package root in both `src/` and `dist/` layouts (both are one level below the root). Since the test imports from `src/`, `skillPath()` resolves to `src/../skill/SKILL.md` = `skill/SKILL.md`. Good.

- [ ] **Step 4: Run to verify pass**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace test`
Expected: PASS (cli + server + recorder).

- [ ] **Step 5: Smoke-test the bin end to end**

Run: `node /Users/nach/Projects/snapshot-trace/src/cli.mjs skill | head -1`
Expected: prints the first line of the stub SKILL.md.

- [ ] **Step 6: Commit**

```bash
git -C /Users/nach/Projects/snapshot-trace add src/cli.mjs skill/SKILL.md test/cli.test.ts
git -C /Users/nach/Projects/snapshot-trace commit -m "feat: cli with serve + skill [--install]"
```

---

## Task 7: Skill content, button templates, README, LICENSE

**Files:**
- Modify: `/Users/nach/Projects/snapshot-trace/skill/SKILL.md` (replace stub)
- Create: `/Users/nach/Projects/snapshot-trace/templates/vue.txt`
- Create: `/Users/nach/Projects/snapshot-trace/templates/react.txt`
- Create: `/Users/nach/Projects/snapshot-trace/templates/vanilla.txt`
- Create: `/Users/nach/Projects/snapshot-trace/README.md`
- Create: `/Users/nach/Projects/snapshot-trace/LICENSE`

**Interfaces:**
- Consumes: the full public API from Tasks 2–6 (`emit`, `createRecorder`, `serve`).
- Produces: documentation artifacts only — no code behavior. Verified by content assertions + an updated CLI test.

- [ ] **Step 1: Write `templates/vanilla.txt`**

```html
<!-- Plain-DOM REC button. Renders only in dev (createRecorder gates itself). -->
<button id="snapshot-rec">●REC</button>
<script type="module">
  import { createRecorder } from 'snapshot-trace'
  const rec = createRecorder()
  const btn = document.getElementById('snapshot-rec')
  const paint = () => {
    btn.textContent = rec.isRecording() ? '■STOP' : '●REC'
    btn.style.color = rec.isRecording() ? 'red' : ''
  }
  rec.subscribe(paint); paint()
  btn.addEventListener('click', () => rec.toggle())
</script>
```

- [ ] **Step 2: Write `templates/react.txt`**

```tsx
import { useSyncExternalStore, useRef } from 'react'
import { createRecorder } from 'snapshot-trace'

export function SnapshotRecButton() {
  const rec = useRef(createRecorder()).current
  const recording = useSyncExternalStore(rec.subscribe, rec.isRecording, () => false)
  return (
    <button onClick={() => rec.toggle()} style={{ color: recording ? 'red' : undefined }}>
      {recording ? '■STOP' : '●REC'}
    </button>
  )
}
```

- [ ] **Step 3: Write `templates/vue.txt`**

```vue
<script setup lang="ts">
import { ref, onUnmounted } from 'vue'
import { createRecorder } from 'snapshot-trace'

const rec = createRecorder()
const recording = ref(rec.isRecording())
const off = rec.subscribe(() => { recording.value = rec.isRecording() })
onUnmounted(off)
</script>

<template>
  <button :style="{ color: recording ? 'red' : undefined }" @click="rec.toggle()">
    {{ recording ? '■STOP' : '●REC' }}
  </button>
</template>
```

- [ ] **Step 4: Write the real `skill/SKILL.md`**

````markdown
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
````

- [ ] **Step 5: Write `LICENSE`** (MIT, year 2026, holder "snapshot-trace contributors").

```
MIT License

Copyright (c) 2026 snapshot-trace contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

- [ ] **Step 6: Write `README.md`**

````markdown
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
````

- [ ] **Step 7: Add a CLI test asserting the real skill content**

Append to `test/cli.test.ts`:

```ts
it('skill output contains the setup + workflow sections', async () => {
  let out = ''
  const orig = process.stdout.write.bind(process.stdout)
  ;(process.stdout as any).write = (s: string) => { out += s; return true }
  await run(['skill'])
  ;(process.stdout as any).write = orig
  expect(out).toContain('One-time setup')
  expect(out).toContain('The debugging loop')
  expect(out).toContain('/tmp/snapshot-trace.json')
})
```

- [ ] **Step 8: Run the full suite**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace test`
Expected: PASS (recorder + server + cli, including the new skill-content assertion).

- [ ] **Step 9: Commit**

```bash
git -C /Users/nach/Projects/snapshot-trace add skill/SKILL.md templates/ README.md LICENSE test/cli.test.ts
git -C /Users/nach/Projects/snapshot-trace commit -m "docs: skill content, button templates, README, LICENSE"
```

---

## Task 8: Final build verification + publish dry-run

**Files:** none (verification only).

**Interfaces:** confirms the package is consumable and publishable.

- [ ] **Step 1: Clean build**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace run build`
Expected: `dist/` contains `recorder.js`, `recorder.cjs`, `recorder.d.ts`, `cli.mjs`, `server.mjs`. No errors.

- [ ] **Step 2: Verify the built bin resolves the skill**

Run: `node /Users/nach/Projects/snapshot-trace/dist/cli.mjs skill | head -1`
Expected: prints `# snapshot-trace ...` (the real skill, proving `../skill/SKILL.md` resolves from `dist/`).

- [ ] **Step 3: Verify the listener boots and accepts a POST**

Run:
```bash
SNAPSHOT_TRACE_OUT=/tmp/snapshot-trace.smoke.json node /Users/nach/Projects/snapshot-trace/dist/cli.mjs serve &
sleep 1
curl -s -X POST http://localhost:7878/snapshot -d '{"frames":[{"t":0,"event":"smoke","detail":{}}]}'
cat /tmp/snapshot-trace.smoke.json
kill %1
```
Expected: curl returns `{"ok":true,...}` and the file contains the posted body.

- [ ] **Step 4: Publish dry-run (verify the file whitelist)**

Run: `npm --prefix /Users/nach/Projects/snapshot-trace pack --dry-run`
Expected: tarball lists `dist/`, `skill/SKILL.md`, `templates/*.txt`, `README.md`, `LICENSE` — and NOT `src/`, `test/`, `node_modules/`.

- [ ] **Step 5: Commit any final tweaks (if Step 4 revealed missing `files` entries)**

```bash
git -C /Users/nach/Projects/snapshot-trace add -A
git -C /Users/nach/Projects/snapshot-trace commit -m "chore: finalize package for publish" || echo "nothing to commit"
```

---

## Self-Review notes

- **Spec coverage:** §3 distribution (Task 1 package.json `bin`/`exports`/`files`), §4 recorder API + safe-degrade (Tasks 2–4), §5 listener + flags/env (Task 5), §6 CLI (Task 6), §7 skill two halves + templates (Task 7), §8 repo structure (all), §9 tests (Tasks 2–6 + 7's content test), §10 build/publish (Tasks 1, 8). No gaps.
- **Deferred items** (§11): multi-repo `--out` is implemented (Task 5); per-dir default path intentionally not built (YAGNI); Vue/React wrapper packages intentionally not built (templates suffice).
- **Type consistency:** `Recorder`/`Frame`/`emit`/`createRecorder`/`flush`/`resolveEnabled` names are stable across Tasks 2–4; `createServer`/`startFromArgv`/`parseArgs` stable across Tasks 5–6; `run(argv)` stable across Task 6–7.
- **Naming:** bus `__snapshotTraceBus`, source `"snapshot-trace"`, endpoint `:7878/snapshot`, out `/tmp/snapshot-trace.json` — consistent everywhere.
