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
