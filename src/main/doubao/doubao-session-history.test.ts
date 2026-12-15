import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { parseDoubaoHistoryFile } from '../ai-vault/scanners/doubao/session-scanner-doubao-parser'
import {
  parseDoubaoCloudSessionList,
  selectDoubaoCloudSessions,
  type DoubaoCloudSession
} from './doubao-session-history'

it('preserves cloud IDs and transcript bytes while rejecting non-string or unsafe IDs', async () => {
  const session = {
    session_id: '90071992547409931',
    title: 'Cloud history',
    cwd: '/work/project',
    updated_at: '2026-01-03T00:00:00.000Z'
  }
  expect(
    parseDoubaoCloudSessionList(
      JSON.stringify({
        is_error: false,
        result: {
          sessions: [
            session,
            { ...session, session_id: Number('90071992547409931') },
            { ...session, session_id: '../escape' }
          ]
        }
      })
    )
  ).toEqual([session])
  const root = await mkdtemp(join(tmpdir(), 'doubao-history-'))
  try {
    const path = join(root, '90071992547409931.json')
    await writeFile(
      path,
      JSON.stringify({
        version: 1,
        session,
        turns: [{ query: '问题 "a"\\b\n下一行\n', response: '答复\n' }]
      })
    )
    const messages: { role: string; text: string }[] = []
    const parsed = await parseDoubaoHistoryFile(
      {
        path,
        mtimeMs: Date.parse(session.updated_at),
        modifiedAt: session.updated_at
      },
      'linux',
      { active: true, push: (message) => messages.push({ role: message.role, text: message.text }) }
    )
    expect(parsed?.sessionId).toBe('90071992547409931')
    expect(parsed?.messageCount).toBe(2)
    expect(parsed?.resumeCommand).toBe("cd '/work/project' && doubao --resume '90071992547409931'")
    expect(messages).toEqual([
      { role: 'user', text: '问题 "a"\\b\n下一行\n' },
      { role: 'assistant', text: '答复\n' }
    ])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('keeps older workspace conversations outside the global recency limit', () => {
  const rows: DoubaoCloudSession[] = [
    {
      session_id: '10',
      title: 'Recent elsewhere',
      cwd: '/work/other',
      updated_at: '2026-01-03T00:00:00.000Z'
    },
    {
      session_id: '11',
      title: 'Older project',
      cwd: '/work/project',
      updated_at: '2026-01-02T00:00:00.000Z'
    },
    {
      session_id: '12',
      title: 'Unrelated',
      cwd: '/work/project-other',
      updated_at: '2026-01-01T00:00:00.000Z'
    }
  ]
  expect(selectDoubaoCloudSessions(rows, 1, ['/work/project'], false)).toEqual({
    recent: [rows[0]],
    scoped: [rows[1]]
  })
  expect(selectDoubaoCloudSessions(rows, 1, ['/work/project'], true)).toEqual({
    recent: [],
    scoped: [rows[1]]
  })
})
