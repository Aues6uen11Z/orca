import { isDeepStrictEqual } from 'node:util'
import {
  agentJournalItemKey,
  agentJournalSubmissionKey,
  parseAgentJournalItemKey
} from '../../shared/agent-session/journal/agent-session-journal-item-key'
import {
  agentJournalTurnBody,
  readAgentJournalTurn
} from '../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import type {
  AgentJournalProducerLinkage,
  AgentJournalRenderItem
} from '../../shared/agent-session/journal/agent-session-journal-types'
import {
  createHistoryCatchUpBatch,
  captureHistoryCatchUpView,
  runHistoryCatchUp
} from '../native-chat/agent-session-wire/acquisition/structured-agent-session-history-catch-up'
import { nativeCopyCoverage } from '../native-chat/agent-session-journal/context-epochs/journal-history-origin'
import type { StructuredAgentSessionEventSink } from '../native-chat/agent-session-wire/journal-ingress/structured-agent-session-event-sink'
import type { StructuredAgentSessionLogger } from '../native-chat/agent-session-wire/host/structured-agent-session-logger'
import type { TraexAppServerConnection } from './traex-app-server-connection'
import { projectTraexHistoryTurn } from './traex-history-projection'
import {
  traexRecord,
  traexText,
  traexTurnSchema,
  traexThreadResponseSchema,
  TraexRequestError,
  type TraexTurn
} from './traex-protocol'

// A page's cost is its bytes, not its turn count: one command's output can be megabytes, and a
// page past the request timeout reads as a chat that cannot open.
const PAGE_TARGET_BYTES = 8 * 1024 * 1024
const PAGE_TURNS = { first: 20, min: 1, max: 100 } as const

// The TUI opens a long chat from its newest turns and pages older ones on demand. The journal has
// no lazy path, so older turns are kept as their prompt and final answer.
const FULL_DETAIL_BYTES = 64 * 1024 * 1024

function turnBytes(turns: readonly unknown[]): number {
  return turns.reduce<number>((sum, turn) => sum + Buffer.byteLength(JSON.stringify(turn)), 0)
}

function nextPageTurns(limit: number, turns: readonly unknown[]): number {
  const bytes = turnBytes(turns)
  return bytes === 0
    ? limit
    : Math.min(
        PAGE_TURNS.max,
        Math.max(PAGE_TURNS.min, Math.floor((limit * PAGE_TARGET_BYTES) / bytes))
      )
}

export type TraexHistoryTurn = TraexTurn & { summaryOnly?: true }

export async function readTraexTurns(
  connection: Pick<TraexAppServerConnection, 'request'>,
  threadId: string,
  check: () => void,
  options: { view?: 'full' | 'summary'; sortDirection?: 'asc' | 'desc'; maxBytes?: number } = {}
): Promise<TraexHistoryTurn[]> {
  const turns: TraexHistoryTurn[] = []
  const cursors = new Set<string>()
  let cursor: string | undefined
  let limit: number = PAGE_TURNS.first
  let bytes = 0
  do {
    check()
    const page = await connection
      .request('thread/turns/list', {
        threadId,
        sortDirection: options.sortDirection ?? 'asc',
        itemsView: options.view ?? 'full',
        limit,
        ...(cursor ? { cursor } : {})
      })
      .then(traexRecord)
      .catch(async (error: unknown) => {
        if (cursor || !(error instanceof TraexRequestError) || error.code !== -32601) {
          throw error
        }
        check()
        const result = traexThreadResponseSchema.parse(
          await connection.request('thread/read', {
            threadId,
            includeTurns: true
          })
        )
        if (result.thread.id !== threadId || !result.thread.turns) {
          throw new Error('TRAE CLI did not return the requested thread history')
        }
        return traexRecord({ data: result.thread.turns })
      })
    if (!Array.isArray(page.data)) {
      throw new Error('TRAE CLI did not return thread history')
    }
    turns.push(...page.data.map((turn) => traexTurnSchema.parse(turn)))
    if (turns.length > 10_000) {
      throw new Error('TRAE CLI history exceeds the import limit')
    }
    bytes += turnBytes(page.data)
    limit = nextPageTurns(limit, page.data)
    cursor = traexText(page.nextCursor)
    if (cursor && cursors.has(cursor)) {
      throw new Error('TRAE CLI repeated a history cursor')
    }
    if (cursor) {
      cursors.add(cursor)
    }
  } while (cursor && bytes < (options.maxBytes ?? Infinity))
  return turns
}

export async function readTraexThreadHistory(
  connection: Pick<TraexAppServerConnection, 'request'>,
  threadId: string,
  check: () => void
): Promise<TraexHistoryTurn[]> {
  const turns = await readTraexTurns(connection, threadId, check, { view: 'summary' })
  const newest = await readTraexTurns(connection, threadId, check, {
    sortDirection: 'desc',
    maxBytes: FULL_DETAIL_BYTES
  })
  const full = new Map(newest.map((turn) => [turn.id, turn]))
  return turns.map((turn) => full.get(turn.id) ?? { ...turn, summaryOnly: true })
}

export async function catchUpTraexHistory(input: {
  connection: Pick<TraexAppServerConnection, 'request'>
  threadId: string
  sessionId: string
  sink: StructuredAgentSessionEventSink
  signal: AbortSignal
  logger?: StructuredAgentSessionLogger
  turns?: TraexTurn[]
  primaryThreadId?: string
  producer?: AgentJournalProducerLinkage
}): Promise<void> {
  let turns: TraexTurn[] = []
  await runHistoryCatchUp({
    agentName: 'TRAE CLI',
    scope: 'traex-history',
    sessionId: input.sessionId,
    sink: input.sink,
    signal: input.signal,
    timeoutMs: 30_000,
    logger: input.logger,
    readView: (history, signal) =>
      captureHistoryCatchUpView(history, async () => {
        const keys = new Set<string>()
        for (const turn of turns) {
          signal.throwIfAborted()
          const user = turn.items?.find((item) => item.type === 'userMessage')
          const clientId = user && (traexText(user.clientId) ?? user.id)
          if (clientId) {
            keys.add(agentJournalSubmissionKey(clientId))
          }
          for (const mutation of projectTraexHistoryTurn({
            threadId: input.threadId,
            sessionId: input.sessionId,
            turn,
            epoch: history.cursor().epoch,
            primaryThreadId: input.primaryThreadId,
            producer: input.producer
          })) {
            keys.add(agentJournalItemKey(mutation.identity))
          }
        }
        const items = new Map<string, AgentJournalRenderItem>()
        for (const entry of await history.reads.historyItems([...keys])) {
          if (entry.item) {
            items.set(entry.key, entry.item)
          }
        }
        const commandTurns = new Set<string>()
        await history.reads.visitItems({ kinds: ['turn'] }, (key, _sequence, body) => {
          const turn = readAgentJournalTurn(body)
          if (
            parseAgentJournalItemKey(key)?.provider === 'orca' &&
            turn?.state === 'completed' &&
            turn.providerTurnId
          ) {
            commandTurns.add(turn.providerTurnId)
          }
        })
        return {
          items,
          commandTurns,
          covered: nativeCopyCoverage(await history.reads.historyOrigin(), 'trae', 'traex-turn', {
            kind: 'opaque',
            agent: 'trae',
            value: input.threadId
          })
        }
      }),
    prepare: async ({ view, check, yieldTurn }) => {
      turns = input.turns ?? (await readTraexTurns(input.connection, input.threadId, check))
      const baseline = await view()
      const batch = createHistoryCatchUpBatch()

      for (const turn of turns) {
        check()
        if (baseline.covered?.has(turn.id) || baseline.commandTurns.has(turn.id)) {
          continue
        }
        const user = turn.items?.find((item) => item.type === 'userMessage')
        const clientId = user && (traexText(user.clientId) ?? user.id)
        const represented = clientId && baseline.items.has(agentJournalSubmissionKey(clientId))
        const mutations = projectTraexHistoryTurn({
          threadId: input.threadId,
          sessionId: input.sessionId,
          turn,
          epoch: baseline.physicalCursor.epoch,
          primaryThreadId: input.primaryThreadId,
          producer: input.producer,
          ...(represented && clientId ? { representedClientId: clientId } : {})
        })
        // A turn saved in full must not be rewritten down to its summary once newer history pushes it past the full-detail budget.
        if (
          turn.summaryOnly &&
          mutations.some((mutation) => baseline.items.has(agentJournalItemKey(mutation.identity)))
        ) {
          continue
        }
        for (const mutation of mutations) {
          const key = agentJournalItemKey(mutation.identity)
          const saved = baseline.items.get(key)
          const lifecycle = readAgentJournalTurn(mutation.body)
          const oldTurn = saved && readAgentJournalTurn(saved.body)
          const body = lifecycle
            ? agentJournalTurnBody({
                ...lifecycle,
                userItemId:
                  oldTurn?.userItemId ??
                  (represented && clientId
                    ? agentJournalSubmissionKey(clientId)
                    : lifecycle.userItemId),
                ...(oldTurn?.outcome === 'cancellation'
                  ? { state: oldTurn.state, outcome: oldTurn.outcome }
                  : {})
              })
            : mutation.body
          if (!saved) {
            batch.push({ ...mutation, body })
          } else if (!isDeepStrictEqual(saved.body, body)) {
            batch.revise(
              { ...mutation, body, turnScope: saved.turnScope ?? mutation.turnScope },
              { canonicalItemId: key, revision: saved.revision }
            )
          }
        }
        await yieldTurn()
      }
      return batch.size
        ? batch.finish('traex-history', [
            baseline.physicalCursor.epoch,
            input.threadId,
            turns.map((turn) => turn.id)
          ])
        : null
    }
  })
}
