import type { TraexSession } from './traex-session'

export function requireTraexSession(
  sessions: ReadonlyMap<string, TraexSession>,
  id: string,
  fence: number
): TraexSession {
  const session = sessions.get(id)
  if (!session || session.input.fence !== fence) {
    throw new Error('No matching TRAE CLI child owns this session')
  }
  return session
}
