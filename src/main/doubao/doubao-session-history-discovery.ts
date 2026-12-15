import { mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { resolveExecutableCommandAsync } from '../../shared/shell/command-resolution/node-cli-command-async-resolution'
import { mapWithConcurrency } from '../../shared/concurrency/map-with-concurrency'
import { commandExecFileAsync } from '../git/command-runner/process-capture/command-exec-file'
import {
  recordSessionScanIssue,
  scanIssueTextFromError
} from '../ai-vault/parsing/session-scan-issues'
import { throwIfAiVaultScanCancelled } from '../ai-vault/scan-lifecycle/ai-vault-scan-cancellation'
import { openAiVaultScanSource } from '../ai-vault/scan-lifecycle/ai-vault-scan-progress'
import { scopeOnlyScan } from '../ai-vault/scope/session-scope-cwd'
import type { AiVaultScanIssue } from '../../shared/ai-vault/contracts/ai-vault-types'
import type {
  AiVaultScanOptions,
  FileWithMtime,
  SessionFileDiscovery
} from '../ai-vault/session-scanner-types'
import {
  doubaoHistorySnapshot,
  doubaoHistoryTurns,
  parseDoubaoCloudSessionList,
  selectDoubaoCloudSessions,
  type DoubaoCloudSession
} from './doubao-session-history'

const HISTORY_MAX_BYTES = 16 * 1024 * 1024

export function doubaoHistoryDiscoveries(
  options: AiVaultScanOptions,
  limit: number,
  issues: AiVaultScanIssue[]
): Promise<SessionFileDiscovery>[] {
  return options.doubaoHistoryDir
    ? [discoverDoubaoHistory(options, options.doubaoHistoryDir, limit, issues)]
    : []
}

async function discoverDoubaoHistory(
  options: AiVaultScanOptions,
  rootDir: string,
  limit: number,
  issues: AiVaultScanIssue[]
): Promise<SessionFileDiscovery> {
  const discovery: SessionFileDiscovery = { agent: 'doubao', rootDir, files: [] }
  const close = openAiVaultScanSource(options.signal, 'doubao')
  try {
    const home = process.env.HOME ?? process.env.USERPROFILE ?? homedir()
    const env: NodeJS.ProcessEnv = { ...process.env, ORCA_BACKGROUND_LAUNCH: '1' }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.BUN_BE_BUN
    const extra =
      process.platform === 'win32'
        ? [process.env.APPDATA && join(process.env.APPDATA, 'npm')].filter(
            (path) => path !== undefined
          )
        : [join(home, '.local', 'bin'), join(home, '.npm-global', 'bin'), '/usr/local/bin']
    env.PATH = [env.PATH ?? '', ...extra].join(delimiter)
    const command = await resolveExecutableCommandAsync('doubao', {
      pathEnv: env.PATH,
      homePath: home,
      signal: options.signal
    })
    if (!command) {
      return discovery
    }
    const run = async (args: string[]): Promise<string> =>
      (
        await commandExecFileAsync(command, args, {
          env,
          timeout: 30_000,
          maxBuffer: HISTORY_MAX_BYTES,
          signal: options.signal
        })
      ).stdout
    const rows = parseDoubaoCloudSessionList(await run(['--list', '--all', '--json']))
    const declared = options.scopePaths ?? []
    const resolved = await Promise.all(declared.map((path) => realpath(path).catch(() => path)))
    const selected = selectDoubaoCloudSessions(
      rows,
      limit,
      [...declared, ...resolved],
      scopeOnlyScan(options)
    )
    await mkdir(rootDir, { recursive: true, mode: 0o700 })
    const files = await mapWithConcurrency(
      [...selected.recent, ...selected.scoped],
      4,
      async (row) => {
        try {
          return await materializeHistory(rootDir, row, run, options.signal)
        } catch (error) {
          throwIfAiVaultScanCancelled(options.signal)
          recordSessionScanIssue(issues, {
            agent: 'doubao',
            path: rootDir,
            ...scanIssueTextFromError(error)
          })
          return null
        }
      }
    )
    discovery.files = files.slice(0, selected.recent.length).filter((file) => file !== null)
    discovery.scopeFiles = files.slice(selected.recent.length).filter((file) => file !== null)
    return discovery
  } catch (error) {
    throwIfAiVaultScanCancelled(options.signal)
    recordSessionScanIssue(issues, {
      agent: 'doubao',
      path: rootDir,
      ...scanIssueTextFromError(error)
    })
    return discovery
  } finally {
    close()
  }
}

async function materializeHistory(
  rootDir: string,
  row: DoubaoCloudSession,
  run: (args: string[]) => Promise<string>,
  signal?: AbortSignal
): Promise<FileWithMtime> {
  const path = join(rootDir, `${row.session_id}.json`)
  const cached = await readFile(path, 'utf8')
    .then((text) => doubaoHistorySnapshot(JSON.parse(text)))
    .catch(() => null)
  if (!cached || JSON.stringify(cached.session) !== JSON.stringify(row)) {
    const turns = doubaoHistoryTurns(JSON.parse(await run(['--export', row.session_id])))
    if (!turns) {
      throw new Error('Doubao CLI did not return conversation history')
    }
    signal?.throwIfAborted()
    const temporary = `${path}.${randomUUID()}.tmp`
    try {
      await writeFile(temporary, JSON.stringify({ version: 1, session: row, turns }), {
        mode: 0o600,
        flag: 'wx'
      })
      signal?.throwIfAborted()
      await rename(temporary, path)
    } finally {
      await rm(temporary, { force: true })
    }
  }
  const info = await stat(path)
  return {
    path,
    mtimeMs: Date.parse(row.updated_at),
    modifiedAt: row.updated_at,
    sizeBytes: info.size
  }
}
