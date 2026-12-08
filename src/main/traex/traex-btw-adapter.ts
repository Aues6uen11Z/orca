import type { AgentSessionBtwInput } from '../../shared/agent-session/conversation-context/agent-session-btw'
import type { TraexSession } from './traex-session'
import { traexBtw } from './traex-btw'

/** The chat's live TRAE CLI session answers; one that is gone or still opening cannot. */
export function askTraexBtw(
  session: TraexSession | undefined,
  input: AgentSessionBtwInput
): Promise<{ answer: string } | { refused: string }> {
  if (!session?.threadId) {
    return Promise.resolve({ refused: 'This chat is not ready for a side question yet.' })
  }
  return traexBtw(session).ask(input.question, input.signal)
}
