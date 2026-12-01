import type { BotToolServer } from '../../shared/bot-tools'

/** Tool servers as additive app-server thread config. */
export function botToolsThreadConfig(servers: readonly BotToolServer[]): Record<string, unknown> {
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
      return server.env ? [...entries, [`${key}.env`, server.env]] : entries
    })
  )
}
