import { describe, it, expect, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { symlinkSync, rmSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const REAL = '/Users/nach/Projects/snapshot-trace/src/cli.mjs'
const dir = mkdtempSync(join(tmpdir(), 'st-bin-'))
const link = join(dir, 'snapshot-trace')
symlinkSync(REAL, link)

afterAll(() => { try { rmSync(dir, { recursive: true, force: true }) } catch {} })

describe('cli invoked through a bin symlink', () => {
  it('skill runs and prints through the symlink', () => {
    const out = execFileSync('node', [link, 'skill'], { encoding: 'utf8' })
    expect(out).toContain('snapshot-trace')
  })

  it('unknown command exits non-zero through the symlink', () => {
    let code = 0
    try {
      execFileSync('node', [link, 'frobnicate'], { stdio: 'pipe' })
    } catch (e: any) {
      code = e.status ?? 1
    }
    expect(code).not.toBe(0)
  })
})
