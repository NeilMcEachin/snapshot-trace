import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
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
    Object.defineProperty(globalThis, 'navigator', {
      value: { clipboard: { writeText } },
      writable: true,
    })
    const r = createRecorder({ enabled: true })
    r.start()
    await r.stop()
    expect(writeText).toHaveBeenCalledOnce()
  })
})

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

  it('explicit enabled:true forces enabled', async () => {
    process.env.NODE_ENV = 'production'
    ;(globalThis as any).window.location = { hostname: 'example.com' }
    const r = createRecorder({ enabled: true })
    r.start()
    expect(r.isRecording()).toBe(true)
  })

  it('enabled on localhost when no env signal resolves', () => {
    delete process.env.NODE_ENV
    ;(globalThis as any).window.location = { hostname: 'localhost' }
    const r = createRecorder()
    r.start()
    expect(r.isRecording()).toBe(true)
  })

  it('enabled on 127.0.0.1 hostname', () => {
    delete process.env.NODE_ENV
    ;(globalThis as any).window.location = { hostname: '127.0.0.1' }
    const r = createRecorder()
    r.start()
    expect(r.isRecording()).toBe(true)
  })
})
