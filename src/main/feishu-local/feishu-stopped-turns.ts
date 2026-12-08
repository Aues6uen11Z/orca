const STOPS_LIVE_FOR_MS = 10 * 60_000
const stopped = new Map<string, number>()

/** The /stop command is ending this chat's turn; its own message tells the requester. */
export function noteFeishuStop(sessionId: string): void {
  const now = Date.now()
  for (const [id, at] of stopped) {
    if (now - at > STOPS_LIVE_FOR_MS) {
      stopped.delete(id)
    }
  }
  stopped.set(sessionId, now)
}

/** Whether the /stop command ended this chat's turn just now; asked once, for that turn's card. */
export function takeFeishuStop(sessionId: string): boolean {
  const at = stopped.get(sessionId)
  stopped.delete(sessionId)
  return at !== undefined && Date.now() - at <= STOPS_LIVE_FOR_MS
}

/** The command's cancel failed, so the turn goes on and no card is held back. */
export function forgetFeishuStop(sessionId: string): void {
  stopped.delete(sessionId)
}
