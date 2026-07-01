import { createServer as createNetServer } from 'node:net'

import { createServer as createSnapshotServer } from './server.mjs'

// Minimal shape of the bits of a Vite plugin we use, so `vite` stays an optional
// peer (consumers already have it) and this package needs no dep on it.
interface ViteDevServer {
  httpServer?: { once(event: 'close', cb: () => void): void } | null
}
interface VitePlugin {
  name: string
  apply?: 'serve' | 'build'
  config?: () => { define: Record<string, string> } | Promise<{ define: Record<string, string> }>
  configureServer?: (server: ViteDevServer) => void
}

const DEFAULT_PORT = 7878
const MAX_PORT_TRIES = 20

// Injected so the browser recorder targets whatever port we landed on. Custom
// name (not import.meta.env.*) to avoid clashing with Vite's own env handling.
export const SNAPSHOT_TRACE_PORT_DEFINE = '__SNAPSHOT_TRACE_PORT__'

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = createNetServer()
    srv.once('error', () => resolve(false))
    srv.once('listening', () => srv.close(() => resolve(true)))
    srv.listen(port, '127.0.0.1')
  })
}

async function findOpenPort(start: number): Promise<number> {
  for (let port = start; port < start + MAX_PORT_TRIES; port += 1) {
    if (await isPortFree(port)) return port
  }
  return start
}

/**
 * Runs the snapshot-trace listener inside the Vite dev server, so it starts and
 * stops with `pnpm dev` — no second terminal, no orphaned process. Falls back off
 * a taken port and injects the resolved port so the recorder POSTs to it.
 */
export function snapshotTrace(opts: { port?: number; out?: string } = {}): VitePlugin {
  let resolvedPort = opts.port ?? DEFAULT_PORT
  let server: ReturnType<typeof createSnapshotServer> | null = null

  const stop = () => {
    server?.close()
    server = null
  }

  return {
    name: 'snapshot-trace',
    apply: 'serve',
    async config() {
      resolvedPort = await findOpenPort(opts.port ?? DEFAULT_PORT)
      return {
        define: {
          [SNAPSHOT_TRACE_PORT_DEFINE]: JSON.stringify(String(resolvedPort)),
        },
      }
    },
    configureServer(devServer) {
      server = createSnapshotServer({ port: resolvedPort, out: opts.out })
      server.listen(resolvedPort, '127.0.0.1', () => {
        process.stdout.write(
          `snapshot-trace listening on http://localhost:${resolvedPort}\n`,
        )
      })
      devServer.httpServer?.once('close', stop)
      process.once('exit', stop)
    },
  }
}
