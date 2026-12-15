import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import {
  AGENT_SESSION_CALLER_FILE_CLEAR_ENV,
  AGENT_SESSION_CALLER_FILE_ENV
} from '../../shared/agent-session/lifecycle/launch/agent-session-caller-file'
import { readNodeFileHandleWithinLimit } from '../../shared/file-content/node-bounded-file-reader'
import { RuntimeClientError } from './connection/types'

const allowed = new Set(AGENT_SESSION_CALLER_FILE_ENV)

export async function applyAgentSessionCallerFile(
  env: NodeJS.ProcessEnv,
  path: unknown
): Promise<void> {
  if (path === undefined) {
    return
  }
  const invalid = () =>
    new RuntimeClientError('invalid_argument', 'Invalid private Orca caller file')
  if (typeof path !== 'string' || !path) {
    throw invalid()
  }
  const flags =
    constants.O_RDONLY |
    (process.platform === 'win32' ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK)
  const handle = await open(path, flags).catch(() => {
    throw invalid()
  })
  let raw: unknown
  try {
    const { buffer, stats } = await readNodeFileHandleWithinLimit(handle, 64 * 1024, {
      regularFileOnly: true
    })
    if (
      process.platform !== 'win32' &&
      (stats.uid !== process.getuid?.() || (stats.mode & 0o077) !== 0)
    ) {
      throw invalid()
    }
    raw = JSON.parse(buffer.toString('utf8'))
  } catch {
    throw invalid()
  } finally {
    await handle.close()
  }
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    !('version' in raw) ||
    raw.version !== 1 ||
    !('env' in raw) ||
    !raw.env ||
    typeof raw.env !== 'object' ||
    Array.isArray(raw.env)
  ) {
    throw invalid()
  }
  const entries = Object.entries(raw.env)
  if (
    !entries.length ||
    entries.some(
      ([key, value]) => !allowed.has(key) || typeof value !== 'string' || value.includes('\0')
    )
  ) {
    throw invalid()
  }
  if (
    !entries.some(
      ([key, value]) =>
        (key === 'ORCA_AGENT_SESSION_ID' || key === 'ORCA_TERMINAL_HANDLE') &&
        typeof value === 'string' &&
        value.trim()
    )
  ) {
    throw invalid()
  }
  for (const key of AGENT_SESSION_CALLER_FILE_CLEAR_ENV) {
    delete env[key]
  }
  for (const [key, value] of entries) {
    if (typeof value === 'string') {
      env[key] = value
    }
  }
}
