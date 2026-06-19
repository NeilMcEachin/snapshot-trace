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
})
