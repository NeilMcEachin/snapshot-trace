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

function viteDev(): boolean | undefined {
  try {
    // import.meta.env only exists under bundlers; guard for plain Node.
    const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env
    return env ? Boolean(env.DEV) : undefined
  } catch {
    return undefined
  }
}

export function resolveEnabled(explicit?: boolean, devSignal: () => boolean | undefined = viteDev): boolean {
  if (typeof explicit === 'boolean') return explicit
  const vd = devSignal()
  if (typeof vd === 'boolean') return vd
  if (typeof process !== 'undefined' && process.env && process.env.NODE_ENV) {
    return process.env.NODE_ENV !== 'production'
  }
  const host = win()?.location?.hostname
  return host === 'localhost' || host === '127.0.0.1'
}
