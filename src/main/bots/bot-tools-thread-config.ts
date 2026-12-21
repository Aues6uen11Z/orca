import type { BotToolServer } from '../../shared/bot-tools'
import { ORCA_AGENT_SESSION_ID_ENV } from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'

/** Tool servers as additive app-server thread config. */
export function botToolsThreadConfig(
  servers: readonly BotToolServer[],
  session?: {
    sessionId?: string
    botId?: string | null
    hostNames?: ReadonlySet<string>
  }
): Record<string, unknown> {
  return Object.fromEntries(
    servers.flatMap((server): [string, unknown][] => {
      const key = `mcp_servers.${server.name}`
      if ('url' in server) {
        const entries: [string, unknown][] = [[`${key}.url`, server.url]]
        if (server.headers) {
          entries.push([`${key}.http_headers`, server.headers])
        }
        return entries
      }
      const entries: [string, unknown][] = [
        [`${key}.command`, server.command],
        [`${key}.args`, server.args]
      ]
      // A bot's own servers learn the calling session; the host list's are shared across chats.
      const env =
        session?.sessionId !== undefined &&
        session.botId != null &&
        !session.hostNames?.has(server.name)
          ? { ...server.env, [ORCA_AGENT_SESSION_ID_ENV]: session.sessionId }
          : server.env
      return env ? [...entries, [`${key}.env`, env]] : entries
    })
  )
}
