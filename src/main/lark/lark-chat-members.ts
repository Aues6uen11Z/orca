// Cached chat-member display-name lookup shared by topic history and inbound sender naming.
import type { LarkRestClient } from './lark-rest-client'

const MAX_MEMBER_PAGES = 5
const chatMembers = new Map<string, Promise<Map<string, string>>>()

export function loadLarkChatMembers(
  client: Pick<LarkRestClient, 'listChatMembers'>,
  appId: string,
  chatId: string
): Promise<Map<string, string>> {
  const key = `${appId}:${chatId}`
  const existing = chatMembers.get(key)
  if (existing) {
    return existing
  }
  const fetchAll = async () => {
    const result = new Map<string, string>()
    let pageToken: string | undefined
    try {
      for (let page = 0; page < MAX_MEMBER_PAGES; page += 1) {
        const res = await client.listChatMembers(chatId, {
          pageSize: 100,
          pageToken,
          maxRateLimitRetries: 0
        })
        for (const m of res.items) {
          if (m.name && m.name !== m.openId) {
            result.set(m.openId, m.name)
          }
        }
        if (!res.hasMore || !res.pageToken) {
          return { result, incomplete: false }
        }
        pageToken = res.pageToken
      }
      return { result, incomplete: false }
    } catch {
      return { result, incomplete: true }
    }
  }
  const pending: Promise<Map<string, string>> = fetchAll().then(({ result, incomplete }) => {
    if (incomplete && chatMembers.get(key) === pending) {
      chatMembers.delete(key)
    }
    return result
  })
  chatMembers.set(key, pending)
  return pending
}

export function clearLarkChatMembersCache(appId?: string): void {
  if (!appId) {
    chatMembers.clear()
    return
  }
  const prefix = `${appId}:`
  for (const key of chatMembers.keys()) {
    if (key.startsWith(prefix)) {
      chatMembers.delete(key)
    }
  }
}
