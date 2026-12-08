/** A side question on a chat: answered once, without tools, and never written to the chat's history. */
export type AgentSessionBtwResult = { answer: string } | { refused: string }

export type AgentSessionBtwInput = {
  sessionId: string
  question: string
  signal?: AbortSignal
}
