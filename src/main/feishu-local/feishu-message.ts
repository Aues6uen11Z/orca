import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { z } from 'zod'

export const FEISHU_MESSAGE_EVENT = 'im.message.receive_v1'
export const FEISHU_CARD_ACTION_EVENT = 'card.action.trigger'
const messageKind = lazyZodSchema(() => z.enum(['text', 'image', 'file', 'post']))
const text = lazyZodSchema(() =>
  z.object({ text: z.string().refine((s) => s.trim().length > 0 && !s.includes('\0')) })
)
const openId = lazyZodSchema(() => z.string().regex(/^ou_[a-zA-Z0-9_-]{1,120}$/))
const messageId = lazyZodSchema(() => z.string().regex(/^om_[a-zA-Z0-9_-]{1,120}$/))
const event = lazyZodSchema(() =>
  z.object({
    app_id: z.string(),
    event_id: z.string().min(1).max(256),
    sender: z.object({
      sender_type: z.enum(['user', 'app', 'bot']),
      sender_name: z.string().trim().min(1).max(200).optional().catch(undefined),
      sender_id: z.object({ open_id: openId })
    }),
    message: z.object({
      message_id: messageId,
      chat_id: z.string().regex(/^oc_[a-zA-Z0-9_-]{1,120}$/),
      chat_type: z.enum(['p2p', 'group']),
      message_type: messageKind,
      create_time: z.string().regex(/^\d{13}$/),
      content: z
        .string()
        .min(1)
        .max(64 * 1024),
      root_id: z.union([messageId, z.literal('')]).optional(),
      parent_id: z.union([messageId, z.literal('')]).optional(),
      thread_id: z
        .string()
        .regex(/^(?:om[t]?_[a-zA-Z0-9_-]+)?$/)
        .optional(),
      mentions: z
        .array(
          z.object({
            key: z.string(),
            id: z.object({ open_id: openId.optional(), app_id: z.string().optional() }).optional(),
            name: z.string().optional()
          })
        )
        .optional()
    })
  })
)

type Message = z.infer<typeof event>['message']
export type FeishuMessage = Omit<Message, 'mentions'> & {
  type?: typeof FEISHU_MESSAGE_EVENT
  sender_id: string
  event_id: string
  sender_type?: 'user' | 'bot'
  sender_name?: string
  sender_unverified?: true
  agent?: true
  root_id?: string
  reply_to?: string
  thread_id?: string
  mentions?: { id: string; key: string; name?: string; appId?: string }[]
}

export function messageText(raw: string): string | undefined {
  try {
    return text.safeParse(JSON.parse(raw)).data?.text
  } catch {
    return undefined
  }
}

export function readFeishuMessage(value: unknown, appId: string): FeishuMessage | null {
  // EventDispatcher flattens the authenticated long-connection envelope's header and event.
  const { data } = event.safeParse(value)
  if (!data || data.app_id !== appId) {
    return null
  }
  const content =
    data.message.message_type === 'text' ? messageText(data.message.content) : data.message.content
  const { parent_id, mentions, ...message } = data.message
  return content
    ? {
        ...message,
        content,
        event_id: data.event_id,
        sender_id: data.sender.sender_id.open_id,
        sender_type: data.sender.sender_type === 'user' ? 'user' : 'bot',
        ...(data.sender.sender_name ? { sender_name: data.sender.sender_name } : {}),
        ...(parent_id ? { reply_to: parent_id } : {}),
        ...(mentions
          ? {
              mentions: mentions.map((mention) => ({
                id: mention.id?.open_id ?? '',
                appId: mention.id?.app_id,
                key: mention.key,
                name: mention.name
              }))
            }
          : {})
      }
    : null
}

export function verifiedOriginal(
  items: unknown,
  mid: string,
  chat: string,
  owner: string,
  kind: Message['message_type'],
  senderKind: 'user' | 'bot' = 'user'
): string | undefined {
  return z
    .tuple([
      z.object({
        message_id: z.literal(mid),
        chat_id: z.literal(chat),
        msg_type: z.literal(kind),
        deleted: z.literal(false).optional(),
        sender: z.object({
          id_type: z.literal('open_id'),
          sender_type: senderKind === 'bot' ? z.enum(['app', 'bot']) : z.literal('user'),
          id: z.literal(owner)
        }),
        body: z.object({ content: z.string().max(64 * 1024) })
      })
    ])
    .safeParse(items).data?.[0].body.content
}

export function matchesPairingOriginal(items: unknown, message: FeishuMessage): boolean {
  const raw = verifiedOriginal(
    items,
    message.message_id,
    message.chat_id,
    message.sender_id,
    'text'
  )
  return raw !== undefined && messageText(raw) === message.content
}
