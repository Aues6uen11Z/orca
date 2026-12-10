import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { z } from 'zod'
import { createHash } from 'node:crypto'
import { dmKey, type Binding } from './feishu-binding'
import type { FeishuMessage } from './feishu-message'
export const feishuRoute = lazyZodSchema(() =>
  z.object({
    external: z.string(),
    chat: z.string(),
    root: z.string(),
    original: z.string(),
    group: z.boolean(),
    thread: z.boolean().optional()
  })
)
export type FeishuRoute = z.infer<typeof feishuRoute>
export function threadKey(b: Binding, chat: string, root: string, _sender?: string) {
  return {
    source: 'feishu-local' as const,
    externalId: createHash('sha256')
      .update(JSON.stringify(['chat-topic', b.account, b.bot, b.app, chat, root]))
      .digest('hex')
  }
}

export function feishuMessageRoute(b: Binding, m: FeishuMessage): FeishuRoute {
  const group = m.chat_type === 'group'
  const thread = group && Boolean(m.thread_id)
  const root = thread ? m.root_id || m.message_id : m.message_id
  const external = group
    ? threadKey(b, m.chat_id, thread ? root : '').externalId
    : m.sender_id === b.owner
      ? dmKey(b).externalId
      : createHash('sha256')
          .update(JSON.stringify(['direct', b.account, b.bot, b.app, m.chat_id, m.sender_id]))
          .digest('hex')
  return { external, chat: m.chat_id, root, original: m.message_id, group, thread }
}
