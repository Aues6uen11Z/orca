import type { OrchestrationDb } from '../../db/orchestration-db'
import type { MessageRow } from '../../db/orchestration-records'
import { readMessageSenderDispatch } from '../../db/messages/message-sender-dispatch'
import { getRemoteDispatch } from '../../db/remote-owned/remote-dispatch-records'
import type { WorkerIdentity } from '../../workers/identity/worker-identity'

export function recordedWorker(
  db: OrchestrationDb | null,
  messageId: string
): WorkerIdentity | null {
  try {
    return db ? readMessageSenderDispatch(db, messageId) : null
  } catch {
    // A label read must not block mail delivery.
    return null
  }
}

export function workerMailAddress(
  db: OrchestrationDb | null,
  recorded: WorkerIdentity | null,
  message: Pick<MessageRow, 'run_id' | 'from_handle' | 'type'>
): string {
  if (message.type !== 'worker_done') {
    return message.from_handle
  }
  try {
    const remote = db && recorded && getRemoteDispatch(db, recorded.dispatchId)
    return remote?.run_id === message.run_id
      ? `dispatch:${remote.dispatch_id}`
      : message.from_handle
  } catch {
    return message.from_handle
  }
}
