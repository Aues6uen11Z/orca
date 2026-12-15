import { asRecord } from '../ai-vault/parsing/session-record-fields'
import { createAiVaultScopeCwdMatcher } from '../../shared/ai-vault/scanning/ai-vault-scope-cwd-match'

export type DoubaoCloudSession = {
  session_id: string
  title: string
  cwd: string | null
  updated_at: string
}

export type DoubaoHistoryTurn = { query: string; response: string }
export type DoubaoHistorySnapshot = {
  version: 1
  session: DoubaoCloudSession
  turns: DoubaoHistoryTurn[]
}

export function doubaoCloudSession(value: unknown): DoubaoCloudSession | null {
  const row = asRecord(value)
  if (
    !row ||
    typeof row.session_id !== 'string' ||
    !/^[1-9]\d{0,31}$/.test(row.session_id) ||
    typeof row.title !== 'string' ||
    typeof row.updated_at !== 'string' ||
    !Number.isFinite(Date.parse(row.updated_at)) ||
    (row.cwd !== null && typeof row.cwd !== 'string')
  ) {
    return null
  }
  return {
    session_id: row.session_id,
    title: row.title,
    cwd: row.cwd,
    updated_at: row.updated_at
  }
}

export function parseDoubaoCloudSessionList(stdout: string): DoubaoCloudSession[] {
  const envelope = asRecord(JSON.parse(stdout))
  const result = asRecord(envelope?.result)
  if (envelope?.is_error === true || !Array.isArray(result?.sessions)) {
    throw new Error('Doubao CLI did not return a session list')
  }
  return result.sessions.map(doubaoCloudSession).filter((row) => row !== null)
}

export function doubaoHistoryTurns(value: unknown): DoubaoHistoryTurn[] | null {
  if (!Array.isArray(value)) {
    return null
  }
  const turns: DoubaoHistoryTurn[] = []
  for (const item of value) {
    const turn = asRecord(item)
    if (!turn || typeof turn.query !== 'string' || typeof turn.response !== 'string') {
      return null
    }
    turns.push({ query: turn.query, response: turn.response })
  }
  return turns
}

export function doubaoHistorySnapshot(value: unknown): DoubaoHistorySnapshot | null {
  const record = asRecord(value)
  if (record?.version !== 1) {
    return null
  }
  const session = doubaoCloudSession(record.session)
  const turns = doubaoHistoryTurns(record.turns)
  return session && turns ? { version: 1, session, turns } : null
}

export function selectDoubaoCloudSessions(
  rows: readonly DoubaoCloudSession[],
  limit: number,
  scopePaths: readonly string[],
  scopeOnly: boolean
): { recent: DoubaoCloudSession[]; scoped: DoubaoCloudSession[] } {
  const ordered = [...rows].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
  const recent = scopeOnly ? [] : ordered.slice(0, limit)
  const ids = new Set(recent.map((row) => row.session_id))
  const inScope = createAiVaultScopeCwdMatcher(scopePaths)
  const scoped = ordered.filter((row) => !ids.has(row.session_id) && inScope(row.cwd))
  return { recent, scoped }
}
