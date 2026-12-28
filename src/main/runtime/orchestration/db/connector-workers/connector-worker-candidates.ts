// The durable half of "are a connector conversation's workers still running": every read it needs, for many
// chats in one pass, with no runtime state, so the orchestration reader thread can run it.
import { ORCHESTRATION_SESSION_WORKERS_LIMIT } from '../../../../../shared/orchestration-session-workers'
import { resolveFleetWorkerOutcome } from '../../../../../shared/orchestration/fleet/orchestration-fleet-outcome-resolution'
import type { OrchestrationDbConnection } from '../orchestration-db'
import {
  projectWorkerAttentionInput,
  readWorkerAttentionInputs,
  type WorkerAttentionInput
} from '../worker-terminal/worker-terminal-attention-query'
import { listWorkerTerminalResources } from '../worker-terminal/worker-terminal-listing'
import { listFederatedDispatchesByIds } from '../../legacy-remote-home/federated-dispatch-store'
import { readSessionPartyRows } from '../worker-terminal/session-party-rows'
import { parseOrcaSessionAddress } from '../../../../../shared/agent-session/identity/orca-session-address'
import { ABANDONED_HERE, isRemoteDispatchTerminal } from '../remote-owned/remote-dispatch-records'
import type {
  ConnectorWorkerCandidates,
  ConnectorWorkerRow,
  RemoteConnectorWorker
} from './connector-worker-candidate-types'

const LISTING_CHUNK = 500

// Each chat's newest Dispatches and paired-server workers, through their own indexes, in one pass.
const CONNECTOR_WORKER_CANDIDATES_SQL = `
  SELECT 'local' AS kind, s.value AS session_id, d.id AS dispatch_id,
    NULL AS environment_id, NULL AS link_state, NULL AS status, NULL AS worker_state,
    0 AS settled_here, NULL AS task_id, NULL AS conversation_id, 0 AS asker_proven
    FROM json_each(?1) s
    JOIN dispatch_contexts d ON d.rowid IN (
      SELECT rowid FROM dispatch_contexts
       WHERE creator_orca_session_id = s.value
       ORDER BY rowid DESC LIMIT ?2
    )
   WHERE d.creator_turn_source = 'connector'
  UNION ALL
  SELECT 'remote' AS kind, d.creator_orca_session_id AS session_id, NULL AS dispatch_id,
    d.environment_id AS environment_id, link.state AS link_state, d.status AS status,
    d.worker_state AS worker_state, d.task_settled_here AS settled_here,
    d.task_id AS task_id, d.conversation_id AS conversation_id, d.asker_proven AS asker_proven
    FROM json_each(?1) s
    JOIN remote_dispatches d ON d.rowid IN (
      SELECT rowid FROM remote_dispatches
       WHERE creator_orca_session_id = s.value ORDER BY rowid DESC LIMIT ?2
    )
    LEFT JOIN remote_run_links link ON link.conversation_id = d.conversation_id
   WHERE d.creator_turn_source = 'connector' AND (
      d.asker_proven = 1 OR EXISTS (
        SELECT 1 FROM remote_placements p WHERE p.task_id = d.task_id AND p.dispatch_id = d.dispatch_id
          AND p.conversation_id = d.conversation_id AND p.asker_unproven = 0
          AND p.creator_orca_session_id IS d.creator_orca_session_id
          AND p.creator_handle IS d.creator_handle AND p.creator_turn_source IS d.creator_turn_source
      )
    )
  UNION ALL
  SELECT 'remote' AS kind, p.creator_orca_session_id AS session_id, NULL AS dispatch_id,
    p.environment_id AS environment_id, link.state AS link_state, 'pending' AS status,
    NULL AS worker_state, 0 AS settled_here, p.task_id AS task_id, p.conversation_id AS conversation_id,
    0 AS asker_proven
    FROM json_each(?1) s
    JOIN remote_placements p ON p.rowid IN (
      SELECT rowid FROM remote_placements
       WHERE creator_orca_session_id = s.value ORDER BY rowid DESC LIMIT ?2
    )
    LEFT JOIN remote_run_links link ON link.conversation_id = p.conversation_id
   WHERE p.creator_turn_source = 'connector' AND p.state = 'reserved' AND p.asker_unproven = 0`

/**
 * These chats' connector-started workers that may still run. A worker settled by its stop or its
 * outcome reads as finished whatever its host says, so it is left out here; liveness, which needs
 * the runtime, decides the rest.
 */
export function readConnectorWorkerCandidates(
  connection: OrchestrationDbConnection,
  sessionIds: readonly string[],
  now: number
): ConnectorWorkerCandidates {
  if (sessionIds.length === 0) {
    return { candidates: [], federated: [], chatParties: [], remote: [] }
  }
  const sessionByDispatch = new Map<string, string>()
  const remote: RemoteConnectorWorker[] = []
  for (const row of connection.db
    .prepare(CONNECTOR_WORKER_CANDIDATES_SQL)
    .all(JSON.stringify([...new Set(sessionIds)]), ORCHESTRATION_SESSION_WORKERS_LIMIT)) {
    if (row.kind === 'local') {
      if (typeof row.session_id === 'string' && typeof row.dispatch_id === 'string') {
        sessionByDispatch.set(row.dispatch_id, row.session_id)
      }
      continue
    }
    if (
      row.kind !== 'remote' ||
      typeof row.session_id !== 'string' ||
      typeof row.environment_id !== 'string' ||
      typeof row.status !== 'string'
    ) {
      continue
    }
    const worker: RemoteConnectorWorker = {
      sessionId: row.session_id,
      environmentId: row.environment_id,
      linkState: typeof row.link_state === 'string' ? row.link_state : null,
      status: row.status,
      worker_state: typeof row.worker_state === 'string' ? row.worker_state : null,
      settledHere: typeof row.settled_here === 'number' ? row.settled_here : 0
    }
    if (worker.settledHere !== ABANDONED_HERE && !isRemoteDispatchTerminal(worker)) {
      remote.push(worker)
    }
  }
  if (sessionByDispatch.size === 0) {
    return { candidates: [], federated: [], chatParties: [], remote }
  }
  const ids = [...sessionByDispatch.keys()]
  const rows: ConnectorWorkerRow[] = []
  // The listing binds one variable per id; a first watch of every recent chat can name thousands.
  for (let offset = 0; offset < ids.length; offset += LISTING_CHUNK) {
    rows.push(
      ...listWorkerTerminalResources(connection, {
        dispatchIds: ids.slice(offset, offset + LISTING_CHUNK)
      })
    )
  }
  const attention = readWorkerAttentionInputs(
    connection,
    rows.map((row) => row.dispatchId)
  )
  const candidates = rows.flatMap((row) => {
    const input = attention.get(row.dispatchId)
    const sessionId = sessionByDispatch.get(row.dispatchId)
    if (!input || !sessionId || isSettled(row, input, now)) {
      return []
    }
    return [{ sessionId, row, attention: input }]
  })
  return {
    remote,
    candidates,
    federated: listFederatedDispatchesByIds(
      connection,
      candidates.map((candidate) => candidate.row.dispatchId)
    ),
    // What resolveOrcaSessionParty reads for a chat assignee; a chat is no worker, so both usually miss.
    chatParties: readSessionPartyRows(
      connection,
      candidates.flatMap(({ row }) => {
        const chat = row.agentTerminalHandle
          ? parseOrcaSessionAddress(row.agentTerminalHandle)
          : null
        return chat ? [chat] : []
      })
    )
  }
}

// The settled half of sessionWorkerState, which no liveness verdict overrides.
function isSettled(row: ConnectorWorkerRow, input: WorkerAttentionInput, now: number): boolean {
  if (row.workerState === 'stopped' || row.workerState === 'abandoned') {
    return true
  }
  const outcome = resolveFleetWorkerOutcome({
    attemptOutcome: projectWorkerAttentionInput(input, now).outcome,
    workerState: row.workerState,
    dispatchStatus: row.dispatchStatus
  })
  return outcome === 'succeeded' || outcome === 'failed'
}
