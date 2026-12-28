import type { FederatedDispatchRow } from '../orchestration-records'
import type { SessionPartyRows } from '../worker-terminal/session-party-rows'
import type { WorkerAttentionInput } from '../worker-terminal/worker-terminal-attention-query'
import type { listWorkerTerminalResources } from '../worker-terminal/worker-terminal-listing'

export type ConnectorWorkerRow = ReturnType<typeof listWorkerTerminalResources>[number]

export type RemoteConnectorWorker = {
  sessionId: string
  environmentId: string
  linkState: string | null
  status: string
  worker_state: string | null
  settledHere: number
}

/** A worker that may still run, with what its live projection needs from the database. */
export type ConnectorWorkerCandidate = {
  sessionId: string
  row: ConnectorWorkerRow
  attention: WorkerAttentionInput
}

/** The workers that may still run, and the paired-host rows of those started on one. */
export type ConnectorWorkerCandidates = {
  remote: RemoteConnectorWorker[]
  candidates: ConnectorWorkerCandidate[]
  federated: FederatedDispatchRow[]
  /** For each chat a candidate is assigned to, the two rows that name its party. */
  chatParties: SessionPartyRows[]
}
