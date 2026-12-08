import { useCallback, useRef, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { AgentSessionBtwResult } from '../../../../../../shared/agent-session/conversation-context/agent-session-btw'

export type NativeChatBtwEntry = {
  id: string
  question: string
  /** The answer once it came; null while asking or when refused. */
  answer: string | null
  /** Why there is no answer; null once answered. */
  refused: string | null
}

export type NativeChatBtw = {
  entries: readonly NativeChatBtwEntry[]
  /** Asks now; resolves to whether an answer came. */
  ask: (question: string) => Promise<boolean>
  dismiss: (id: string) => void
}

/** `/btw` for an agent that answers side questions itself: asked while the chat works, answered in
 *  a small panel, and never written into the chat. Undefined for every other agent. */
export function useNativeChatBtw(args: {
  agent: string
  sessionId: string
  target: RuntimeClientTarget
}): NativeChatBtw | undefined {
  const { agent, sessionId, target } = args
  const [entries, setEntries] = useState<NativeChatBtwEntry[]>([])
  const nextId = useRef(0)
  const ask = useCallback(
    async (question: string): Promise<boolean> => {
      const id = `${sessionId}:${++nextId.current}`
      setEntries((current) => [
        ...current.slice(-19),
        { id, question, answer: null, refused: null }
      ])
      let result: AgentSessionBtwResult
      try {
        result = await callRuntimeRpc<AgentSessionBtwResult>(target, 'agentSession.btw', {
          sessionId,
          question
        })
      } catch (error) {
        result = { refused: error instanceof Error ? error.message : String(error) }
      }
      const answer = 'answer' in result ? result.answer : null
      const refused = 'refused' in result ? result.refused : null
      setEntries((current) =>
        current.map((entry) => (entry.id === id ? { ...entry, answer, refused } : entry))
      )
      return answer !== null
    },
    [sessionId, target]
  )
  const dismiss = useCallback(
    (id: string) => setEntries((current) => current.filter((entry) => entry.id !== id)),
    []
  )
  if (agent !== 'trae') {
    return undefined
  }
  return { entries, ask, dismiss }
}
