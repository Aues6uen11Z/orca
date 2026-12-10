import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { z } from 'zod'
import { ConnectorContextItem } from '../../shared/connector-asker-contract'
import type { BotMember } from '../../shared/bot-types'
import type { FeishuPeople } from './feishu-people'
import { feishuAsker } from '../../shared/bots/feishu-members'

export const feishuStoredContext = lazyZodSchema(() =>
  z
    .string()
    .nullable()
    .transform((raw) => z.array(ConnectorContextItem).parse(raw ? JSON.parse(raw) : []))
)

export const feishuHistoryMessage = lazyZodSchema(() =>
  z.object({
    message_id: z.string().regex(/^om_[a-zA-Z0-9_-]{1,120}$/),
    chat_id: z.string().regex(/^oc_[a-zA-Z0-9_-]{1,120}$/),
    create_time: z.string().regex(/^\d+$/),
    msg_type: z.string(),
    deleted: z.boolean().optional(),
    root_id: z.string().optional(),
    thread_id: z.string().optional(),
    sender: z.object({
      id: z.string().min(1).max(128),
      id_type: z.string(),
      sender_type: z.string(),
      sender_name: z.string().trim().min(1).max(200).optional().catch(undefined),
      open_bot_id: z.string().optional(),
      is_agent: z.boolean().optional()
    }),
    body: z.object({ content: z.string() })
  })
)
type HistoryMessage = z.infer<typeof feishuHistoryMessage>
const object = lazyZodSchema(() => z.record(z.string(), z.unknown()))

function cardText(value: unknown): string {
  const node = object.safeParse(value).data
  if (!node) {
    return ''
  }
  if (['markdown', 'plain_text', 'lark_md'].includes(String(node.tag))) {
    return typeof node.content === 'string' ? node.content : ''
  }
  return node.tag === 'div' ? cardText(node.text) : ''
}

function messageText(message: HistoryMessage): string {
  try {
    const body = object.parse(JSON.parse(message.body.content))
    if (message.msg_type === 'text') {
      return z.string().parse(body.text)
    }
    if (message.msg_type === 'interactive') {
      const elements = object.safeParse(body.body).data?.elements ?? body.elements
      return Array.isArray(elements) ? elements.map(cardText).filter(Boolean).join('\n') : ''
    }
    if (message.msg_type === 'post') {
      const post = Array.isArray(body.content)
        ? body
        : object.parse(body.zh_cn ?? body.en_us ?? Object.values(body)[0])
      const rows = z.array(z.array(object)).parse(post.content)
      return [
        typeof post.title === 'string' ? post.title : '',
        ...rows.map((row) =>
          row
            .map((node) =>
              typeof node.text === 'string'
                ? node.text
                : node.tag === 'at'
                  ? `@${String(node.user_name ?? node.user_id)}`
                  : `[${String(node.tag)}]`
            )
            .join('')
        )
      ].join('\n')
    }
    return `[${message.msg_type} message; attachment contents not included]`
  } catch {
    return '[message content could not be read]'
  }
}

export function feishuHistoryContext(
  items: HistoryMessage[],
  request: {
    chat_id: string
    message_id: string
    create_time: string
    thread_id?: string
    root_id?: string
  },
  binding: { app: string; owner: string | null },
  members: readonly BotMember[],
  people: FeishuPeople['members'] = []
): ConnectorContextItem[] {
  const earlier = [...new Map(items.map((item) => [item.message_id, item])).values()]
    .filter(
      (item) =>
        !item.deleted &&
        (request.thread_id
          ? (!item.thread_id || item.thread_id === request.thread_id) &&
            (!item.root_id ||
              !request.root_id ||
              item.root_id === request.root_id ||
              item.message_id === request.root_id)
          : !item.thread_id) &&
        item.chat_id === request.chat_id &&
        item.message_id !== request.message_id &&
        Number(item.create_time) < Number(request.create_time)
    )
    .sort((a, b) => Number(b.create_time) - Number(a.create_time))
  const context: ConnectorContextItem[] = []
  let remaining = 20_000
  let cut = earlier.length > 20
  for (const item of earlier.slice(0, 20)) {
    const raw = messageText(item).trim()
    if (!raw) {
      continue
    }
    if (remaining <= 0) {
      cut = true
      break
    }
    const limit = Math.min(2000, remaining)
    const suffix = '\n[truncated]'
    const text =
      raw.length > limit
        ? `${raw.slice(0, Math.max(0, limit - suffix.length))}${suffix.slice(0, limit)}`
        : raw
    cut ||= raw.length > limit
    remaining -= text.length
    const userId = item.sender.open_bot_id ?? item.sender.id
    const person = people.find((person) => person.id === userId)
    const name = item.sender.sender_name ?? person?.name ?? userId
    const at = Number(item.create_time)
    const position = {
      messageRef: item.message_id,
      ...(Number.isSafeInteger(at) && at >= 0 && at <= 8_640_000_000_000_000 ? { at } : {})
    }
    if (
      item.sender.sender_type === 'user' &&
      item.sender.id_type === 'open_id' &&
      !item.sender.is_agent &&
      !person?.app
    ) {
      const author = feishuAsker(binding, members, userId, {
        chatId: request.chat_id,
        privateChat: false
      })
      context.push({ kind: author ? 'earlier' : 'no_access', userId, name, text, ...position })
    } else {
      context.push({ kind: 'bot', userId, name, text, ...position })
    }
  }
  return [...(cut ? [{ kind: 'more' as const }] : []), ...context.toReversed()]
}
