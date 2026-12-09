import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { z } from 'zod'
import type { FeishuTransport } from './feishu-transport'

const envelope = lazyZodSchema(() => z.object({ data: z.unknown() }))
const page = lazyZodSchema(() =>
  z.object({
    items: z.array(z.unknown()).default([]),
    has_more: z.boolean().default(false),
    page_token: z.string().optional(),
    trigger_security_conf_limit: z.boolean().optional()
  })
)
const person = lazyZodSchema(() =>
  z.object({
    member_id: z.string().regex(/^ou_[a-zA-Z0-9_-]+$/),
    member_id_type: z.literal('open_id'),
    name: z.string().trim().min(1).max(200)
  })
)
export type FeishuPeople = { members: { id: string; name: string }[]; complete: boolean }

/** One list and all its pages; `complete` is false when a page limit or a security cap cut it short. */
async function feishuPage(
  api: Pick<FeishuTransport, 'request'>,
  path: string,
  params: Record<string, unknown>
): Promise<{ items: unknown[]; complete: boolean }> {
  const items: unknown[] = []
  let complete = true
  let token: string | undefined
  for (let i = 0; i < 10; i++) {
    const data = page.parse(
      envelope.parse(
        await api.request('GET', path, {
          ...params,
          page_size: 100,
          ...(token ? { page_token: token } : {})
        })
      ).data
    )
    items.push(...data.items)
    if (data.trigger_security_conf_limit) {
      complete = false
    }
    if (!data.has_more) {
      return { items, complete }
    }
    if (!data.page_token || data.page_token === token) {
      break
    }
    token = data.page_token
  }
  return { items, complete: false }
}

const listedChat = lazyZodSchema(() =>
  z.object({
    chat_id: z.string().regex(/^oc_[a-zA-Z0-9_-]+$/),
    name: z.string().default('')
  })
)

// Unlike Feishu's other APIs, the bot info body keeps `bot` beside `code`, not under `data`.
const botInfo = lazyZodSchema(() =>
  z.object({ bot: z.object({ open_id: z.string(), app_name: z.string().trim().min(1) }) })
)

/** The Feishu app itself: the name its messages show, and the id a mention of it carries. */
export async function feishuBot(api: Pick<FeishuTransport, 'request'>) {
  return botInfo.parse(await api.request('GET', '/open-apis/bot/v3/info')).bot
}

/** The groups the bot itself is in, by id and name. */
export async function feishuChats(
  api: Pick<FeishuTransport, 'request'>
): Promise<{ chat_id: string; name: string }[]> {
  const { items } = await feishuPage(api, '/open-apis/im/v1/chats', {})
  return items.flatMap((item) => {
    const chat = listedChat.safeParse(item).data
    return chat ? [chat] : []
  })
}

/** The bot's own group membership, never the owner's user-token address book. Agents are listed
 *  beside people: they ask too. */
export async function feishuPeople(
  api: Pick<FeishuTransport, 'request'>,
  signal: AbortSignal
): Promise<FeishuPeople> {
  let complete = true
  const read = async (path: string, params: Record<string, unknown>) => {
    const listed = await feishuPage(api, path, params)
    complete &&= listed.complete
    return listed.items
  }
  const chats = await read('/open-apis/im/v1/chats', {})
  const people = new Map<string, { id: string; name: string }>()
  for (const raw of chats.slice(0, 100)) {
    const chat = z.object({ chat_id: z.string().regex(/^oc_[a-zA-Z0-9_-]+$/) }).parse(raw)
    try {
      for (const entry of await read(`/open-apis/im/v1/chats/${chat.chat_id}/members`, {
        member_id_type: 'open_id'
      })) {
        const p = person.safeParse(entry).data
        if (p) {
          people.set(p.member_id, { id: p.member_id, name: p.name })
        }
      }
    } catch {
      signal.throwIfAborted()
      complete = false
    }
  }
  return { members: [...people.values()], complete: complete && chats.length <= 100 }
}

/** Everyone in one chat, as `/grant all` grants them. */
export async function feishuChatPeople(
  api: Pick<FeishuTransport, 'request'>,
  chatId: string
): Promise<{ id: string; name: string }[]> {
  const { items } = await feishuPage(api, `/open-apis/im/v1/chats/${chatId}/members`, {
    member_id_type: 'open_id'
  })
  return items.flatMap((entry) => {
    const p = person.safeParse(entry).data
    return p ? [{ id: p.member_id, name: p.name }] : []
  })
}

export class FeishuPeopleDirectory {
  private cached?: { at: number; result: Promise<FeishuPeople> }
  async search(api: Pick<FeishuTransport, 'request'>, query: string, signal: AbortSignal) {
    if (!this.cached || Date.now() - this.cached.at > 60_000) {
      const result = feishuPeople(api, AbortSignal.any([signal, AbortSignal.timeout(30_000)]))
      this.cached = { at: Date.now(), result }
      void result.catch(() => {
        if (this.cached?.result === result) {
          this.cached = undefined
        }
      })
    }
    const result = await this.cached.result
    const needle = query.trim().toLocaleLowerCase()
    return {
      ...result,
      members: result.members.filter((p) =>
        `${p.name} ${p.id}`.toLocaleLowerCase().includes(needle)
      )
    }
  }
}
