const STOPS_LIVE_FOR_MS = 24 * 60 * 60_000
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

/** Whether the /stop command ended the turn a reply row answers, so that row's card need not
 *  repeat it. The turn is the one that was running when /stop came: a row of a later turn is
 *  not held, and clears the note. A row that names no start time is held while the note is live. */
export function takeFeishuStop(sessionId: string, turnStartedAt: number | undefined): boolean {
  const at = stopped.get(sessionId)
  if (at === undefined) {
    return false
  }
  stopped.delete(sessionId)
  if (turnStartedAt !== undefined && turnStartedAt > at) {
    return false
  }
  return Date.now() - at <= STOPS_LIVE_FOR_MS
}

/** The command's cancel failed, so the turn goes on and no card is held back. */
export function forgetFeishuStop(sessionId: string): void {
  stopped.delete(sessionId)
}
