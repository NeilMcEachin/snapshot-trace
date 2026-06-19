#!/usr/bin/env node
// src/cli.mjs
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync, realpathSync } from 'node:fs'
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

// Only auto-run when invoked directly (incl. through the npm bin symlink),
// not when imported by tests. Resolve argv[1] through realpath so the
// .bin symlink (and macOS /tmp→/private/tmp) collapses before comparing.
const invokedDirectly =
  process.argv[1] &&
  pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url
if (invokedDirectly) {
  run(process.argv.slice(2)).then((code) => { if (code) process.exit(code) })
}
