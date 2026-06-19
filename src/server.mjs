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
  const port = opts.port ?? (Number(process.env.SNAPSHOT_TRACE_PORT) || 7878)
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
