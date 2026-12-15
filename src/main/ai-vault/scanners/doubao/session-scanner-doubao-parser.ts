import { wslGatedReadFile } from '../../../native-chat/transcript-filesystem/wsl-transcript-fs-access'
import { doubaoHistorySnapshot } from '../../../doubao/doubao-session-history'
import { createAccumulator, finalizeSession } from '../../parsing/session-scanner-accumulator'
import { addSessionText } from '../../parsing/session-scanner-messages'
import type { FileWithMtime } from '../../session-scanner-types'
import type { TranscriptMessageSink } from '../../transcripts/session-transcript-consumers'
import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'

export async function parseDoubaoHistoryFile(
  file: FileWithMtime,
  platform: NodeJS.Platform,
  messages?: TranscriptMessageSink,
  signal?: AbortSignal
): Promise<AiVaultSession | null> {
  const text = await wslGatedReadFile(file.path, 'utf8', 'scan', signal)
  const snapshot = doubaoHistorySnapshot(JSON.parse(text))
  if (!snapshot) {
    return null
  }
  const accumulator = createAccumulator({
    agent: 'doubao',
    file,
    sessionId: snapshot.session.session_id,
    messages
  })
  accumulator.title = snapshot.session.title
  accumulator.cwd = snapshot.session.cwd
  accumulator.updatedAt = snapshot.session.updated_at
  for (const turn of snapshot.turns) {
    signal?.throwIfAborted()
    for (const [role, content] of [
      ['user', turn.query],
      ['assistant', turn.response]
    ] as const) {
      if (content) {
        accumulator.messageCount++
        addSessionText(accumulator, { role, text: content })
      }
    }
    await messages?.drain?.()
  }
  return finalizeSession(accumulator, platform)
}
