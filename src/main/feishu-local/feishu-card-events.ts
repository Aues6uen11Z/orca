import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import type { FeishuStore } from './feishu-store-ops'
import type { Binding } from './feishu-binding'
import type { BotMember } from '../../shared/bot-types'
import type { FeishuCardDelivery } from './feishu-card-delivery'
import { z } from 'zod'

/** The long connection delivers the v2 shape; the flat aliases keep older envelopes readable. */
const click = lazyZodSchema(() =>
  z
    .object({
      context: z
        .object({ open_message_id: z.string().optional(), open_chat_id: z.string().optional() })
        .optional(),
      message_id: z.string().optional(),
      chat_id: z.string().optional(),
      operator: z.object({ open_id: z.string().optional() }).optional(),
      operator_id: z.string().optional(),
      host: z.literal('im_message').optional(),
      action: z.object({ tag: z.string().optional(), value: z.unknown().optional() }).optional(),
      action_tag: z.string().optional(),
      action_value: z.unknown().optional()
    })
    .transform((event) => ({
      operator_id: event.operator?.open_id ?? event.operator_id,
      message_id: event.context?.open_message_id ?? event.message_id,
      chat_id: event.context?.open_chat_id ?? event.chat_id,
      tag: event.action?.tag ?? event.action_tag,
      value: event.action?.value ?? event.action_value
    }))
    .pipe(
      z.object({
        operator_id: z.string().regex(/^ou_[a-zA-Z0-9_-]+$/),
        message_id: z.string().regex(/^om_[a-zA-Z0-9_-]+$/),
        chat_id: z.string().regex(/^oc_[a-zA-Z0-9_-]+$/),
        tag: z.literal('button'),
        value: z.unknown()
      })
    )
)
const choice = lazyZodSchema(() =>
  z.object({
    orca: z.literal('answer'),
    option: z.string().min(1).max(256),
    question: z.string().min(1).max(1024).optional()
  })
)
export function readFeishuClick(event: unknown) {
  const { data, success } = click.safeParse(event)
  if (!success) {
    return null
  }
  try {
    const { value, ...rest } = data
    return {
      ...rest,
      ...choice.parse(JSON.parse(typeof value === 'string' ? value : JSON.stringify(value)))
    }
  } catch {
    return null
  }
}

export async function handleFeishuClick(
  store: FeishuStore,
  b: Binding,
  members: readonly BotMember[],
  cards: FeishuCardDelivery,
  active: () => boolean,
  wake: () => void,
  event: unknown
): Promise<void> {
  const click = readFeishuClick(event)
  if (!click || !active()) {
    return
  }
  const card = await store.claimCardFor(
    b,
    members,
    click.operator_id,
    click.message_id,
    click.chat_id,
    click.option,
    click.question
  )
  try {
    if (card) {
      await cards.publish(card.id)
    }
  } finally {
    wake()
  }
}
