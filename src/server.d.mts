import type { Server } from 'node:http'

export function createServer(opts?: { port?: number; out?: string }): Server

export function startFromArgv(argv: string[]): Server

export function parseArgs(argv: string[]): { port?: number; out?: string }
