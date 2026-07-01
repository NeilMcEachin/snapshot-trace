import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { emit, createRecorder, resolveEnabled } from '../src/recorder'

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
    expect(r.frameCount()).toBe(2)
    ;(globalThis as any).fetch = vi.fn().mockResolvedValue({ ok: true })
    await r.stop()
    const body = JSON.parse((globalThis as any).fetch.mock.calls[0][1].body)
    expect(body.frames.map((f: any) => f.event)).toEqual(['first:phase', 'second:phase'])
    expect(body.frames[0].t).toBeLessThanOrEqual(body.frames[1].t)
    expect(body.source).toBe('snapshot-trace')
  })

  it('frameCount tracks buffered frames and resets on restart', () => {
    const r = createRecorder({ enabled: true })
    expect(r.frameCount()).toBe(0)
    r.start()
    expect(r.frameCount()).toBe(0)
    emit('a:b', {})
    emit('c:d', {})
    expect(r.frameCount()).toBe(2)
    r.start() // no-op while recording; count unchanged
    expect(r.frameCount()).toBe(2)
  })

  it('subscribe fires per frame so a live count can update', () => {
    const r = createRecorder({ enabled: true })
    const cb = vi.fn()
    r.subscribe(cb)
    r.start() // 1
    emit('a:b', {}) // 2
    emit('c:d', {}) // 3
    expect(cb).toHaveBeenCalledTimes(3)
    expect(r.frameCount()).toBe(2)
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

describe('resolveEnabled branches', () => {
  const noVite = () => undefined as boolean | undefined
  const origEnv = process.env.NODE_ENV

  afterEach(() => {
    process.env.NODE_ENV = origEnv
    ;(globalThis as any).window = globalThis as any
    delete (globalThis as any).window.location
  })

  it('explicit false → false', () => {
    expect(resolveEnabled(false, noVite)).toBe(false)
  })

  it('explicit true → true', () => {
    expect(resolveEnabled(true, noVite)).toBe(true)
  })

  it('devSignal true → true (bypasses other branches)', () => {
    process.env.NODE_ENV = 'production'
    expect(resolveEnabled(undefined, () => true)).toBe(true)
  })

  it('devSignal false → false (bypasses other branches)', () => {
    delete process.env.NODE_ENV
    expect(resolveEnabled(undefined, () => false)).toBe(false)
  })

  it('devSignal undefined + NODE_ENV=production → false (safety-critical)', () => {
    process.env.NODE_ENV = 'production'
    expect(resolveEnabled(undefined, noVite)).toBe(false)
  })

  it('devSignal undefined + NODE_ENV=development → true', () => {
    process.env.NODE_ENV = 'development'
    expect(resolveEnabled(undefined, noVite)).toBe(true)
  })

  it('devSignal undefined + no NODE_ENV + unknown hostname → false', () => {
    delete process.env.NODE_ENV
    ;(globalThis as any).window = globalThis as any
    ;(globalThis as any).window.location = { hostname: 'example.com' }
    expect(resolveEnabled(undefined, noVite)).toBe(false)
  })

  it('devSignal undefined + no NODE_ENV + hostname localhost → true', () => {
    delete process.env.NODE_ENV
    ;(globalThis as any).window = globalThis as any
    ;(globalThis as any).window.location = { hostname: 'localhost' }
    expect(resolveEnabled(undefined, noVite)).toBe(true)
  })

  it('devSignal undefined + no NODE_ENV + hostname 127.0.0.1 → true', () => {
    delete process.env.NODE_ENV
    ;(globalThis as any).window = globalThis as any
    ;(globalThis as any).window.location = { hostname: '127.0.0.1' }
    expect(resolveEnabled(undefined, noVite)).toBe(true)
  })
})
