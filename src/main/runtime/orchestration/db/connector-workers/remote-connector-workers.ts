import { ORCHESTRATION_SESSION_WORKERS_LIMIT } from '../../../../../shared/orchestration-session-workers'
import type { OrchestrationDbConnection } from '../orchestration-db'
import { ABANDONED_HERE, isRemoteDispatchTerminal } from '../remote-owned/remote-dispatch-records'

export type RemoteConnectorWorker = {
  sessionId: string
  environmentId: string
  linkState: string | null
  status: string
  worker_state: string | null
  settledHere: number
}

export function readRemoteConnectorWorkers(
  connection: OrchestrationDbConnection,
  sessionIds: readonly string[]
): RemoteConnectorWorker[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: fixed aliases from the remote placement and dispatch schemas.
  const rows = connection.db
    .prepare(`
    SELECT d.creator_orca_session_id AS sessionId, d.environment_id AS environmentId,
      link.state AS linkState, d.status, d.worker_state, d.task_settled_here AS settledHere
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
    SELECT p.creator_orca_session_id AS sessionId, p.environment_id AS environmentId,
      link.state AS linkState, 'pending' AS status, NULL AS worker_state, 0 AS settledHere
    FROM json_each(?1) s
    JOIN remote_placements p ON p.rowid IN (
      SELECT rowid FROM remote_placements
      WHERE creator_orca_session_id = s.value ORDER BY rowid DESC LIMIT ?2
    )
    LEFT JOIN remote_run_links link ON link.conversation_id = p.conversation_id
    WHERE p.creator_turn_source = 'connector' AND p.state = 'reserved' AND p.asker_unproven = 0
  `)
    .all(
      JSON.stringify([...new Set(sessionIds)]),
      ORCHESTRATION_SESSION_WORKERS_LIMIT
    ) as RemoteConnectorWorker[]
  return rows.filter((row) => row.settledHere !== ABANDONED_HERE && !isRemoteDispatchTerminal(row))
}
