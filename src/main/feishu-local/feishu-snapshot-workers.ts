import type {
  ConversationEvent,
  ConversationSnapshot
} from '../external-conversations/external-conversation-events'

export function feishuSnapshotWorkers(
  entry: ConversationSnapshot['conversations'][number]
): Extract<ConversationEvent, { kind: 'workers' }> | null {
  if (entry.workersRunning === undefined || entry.workers === undefined) {
    return null
  }
  return { ...entry, ...entry.workers, kind: 'workers', running: entry.workersRunning }
}
