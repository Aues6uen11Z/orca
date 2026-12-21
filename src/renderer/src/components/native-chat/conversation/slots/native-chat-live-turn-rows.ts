import type { NativeChatTranscriptSlotsInput } from './native-chat-transcript-input'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import { isNativeChatRowInLiveWorkingTurn } from '../../../../../../shared/native-chat/transcript/turns/native-chat-live-turn-membership'

const NO_ROWS: readonly NativeChatMessage[] = []

export function liveTurnRowsForReasoning(
  structureRows: readonly NativeChatMessage[],
  turnKeys: NativeChatTranscriptSlotsInput['turnKeys'],
  liveTurnKey: string | undefined,
  working: boolean,
  unresolvedRowIds: ReadonlySet<string> | undefined
): readonly NativeChatMessage[] {
  return working &&
    structureRows.some((message, index) =>
      isNativeChatRowInLiveWorkingTurn(
        turnKeys[index],
        liveTurnKey,
        working,
        unresolvedRowIds?.has(message.id)
      )
    )
    ? structureRows
    : NO_ROWS
}
