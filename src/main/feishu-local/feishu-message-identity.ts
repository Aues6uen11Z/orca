import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import type { FeishuMessage } from './feishu-message'
import type { FeishuTransport } from './feishu-transport'

const original = lazyZodSchema(() =>
  z.object({
    data: z.object({
      items: z.array(
        z.object({
          message_id: z.string(),
          chat_id: z.string(),
          sender: z.object({
            id: z.string(),
            id_type: z.string(),
            open_bot_id: z.string().optional(),
            sender_name: z.string().trim().min(1).max(200).optional().catch(undefined),
            sender_type: z.enum(['user', 'app', 'bot']),
            is_agent: z.boolean().optional()
          })
        })
      )
    })
  })
)

export async function feishuMessageIdentity(
  api: Pick<FeishuTransport, 'request'>,
  m: FeishuMessage
) {
  const parsed = original.safeParse(
    await api.request('GET', `/open-apis/im/v1/messages/${m.message_id}`, {
      user_id_type: 'open_id'
    })
  ).data
  const sender = parsed?.data.items.find(
    (item) =>
      item.message_id === m.message_id &&
      item.chat_id === m.chat_id &&
      ((item.sender.id_type === 'open_id' && item.sender.id === m.sender_id) ||
        item.sender.open_bot_id === m.sender_id)
  )?.sender
  return sender
    ? { name: sender.sender_name, agent: sender.sender_type !== 'user' ? true : sender.is_agent }
    : null
}
