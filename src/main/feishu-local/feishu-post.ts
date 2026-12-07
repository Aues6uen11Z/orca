import { createHash } from 'node:crypto'
import type { FeishuTransport } from './feishu-transport'
import { FeishuApiError } from './feishu-transport'
import { feishuBot, feishuChats } from './feishu-people'
import type { FeishuPlaces } from '../../shared/bots/feishu-local'
import { feishuPostCard } from './feishu-card-render'

export type FeishuPostChat = { chat_id: string; name: string }

export class FeishuPostRefused extends Error {
  constructor(readonly reason: 'invalid_request' | 'not_in_group' | 'ambiguous' | 'not_connected') {
    super(reason)
  }
}

/** The send itself failed; Feishu's code, or none when it never answered. */
export class FeishuPostFailed extends Error {
  constructor(readonly code: number | null) {
    super(`Feishu post failed (${code ?? 'no answer'})`)
  }
}

/** A post's group: one the bot is in, by its chat id or by a name only one group has. */
export function feishuPostChat(
  chats: readonly FeishuPostChat[],
  target: string
): FeishuPostChat | 'not_in_group' | 'ambiguous' {
  const wanted = target.trim()
  const byId = chats.find((chat) => chat.chat_id === wanted)
  if (byId) {
    return byId
  }
  const named = chats.filter((chat) => chat.name.toLocaleLowerCase() === wanted.toLocaleLowerCase())
  return named.length > 1 ? 'ambiguous' : (named[0] ?? 'not_in_group')
}

const OPEN_ID = /^ou_[a-zA-Z0-9_-]{1,120}$/
export type FeishuPosted = { place: string; label: string; messageId: string }

/** Where a post goes: a person's private chat (`me` is the owner), else a group the bot is in. */
async function postPlace(
  api: Pick<FeishuTransport, 'request'>,
  owner: string,
  target: string
): Promise<{ place: string; receive: string; label: string }> {
  const wanted = target.trim()
  if (wanted === 'me') {
    return { place: wanted, receive: owner, label: 'private chat with the owner' }
  }
  if (OPEN_ID.test(wanted)) {
    return { place: wanted, receive: wanted, label: wanted }
  }
  const chat = feishuPostChat(await feishuChats(api), wanted)
  if (typeof chat === 'string') {
    throw new FeishuPostRefused(chat)
  }
  return { place: chat.chat_id, receive: chat.chat_id, label: chat.name || chat.chat_id }
}

/** One new message, never a reply, so it wakes no topic. */
export async function postFeishuMessage(
  api: Pick<FeishuTransport, 'create' | 'request'>,
  account: string,
  owner: string,
  target: string,
  text: string,
  postId: string
): Promise<FeishuPosted> {
  const { place, receive, label } = await postPlace(api, owner, target)
  const uuid = createHash('sha256')
    .update(JSON.stringify([account, 'post', receive, postId]))
    .digest('hex')
    .slice(0, 48)
  try {
    return {
      place,
      label,
      messageId: await api.create(
        receive,
        { type: 'interactive', content: feishuPostCard(text) },
        uuid
      )
    }
  } catch (error) {
    throw new FeishuPostFailed(error instanceof FeishuApiError ? error.code : null)
  }
}

/** The app the bot is on Feishu, and the groups it is in. */
export async function feishuPlaces(
  api: Pick<FeishuTransport, 'request'>,
  appId: string
): Promise<FeishuPlaces> {
  return { bot: { name: (await feishuBot(api)).app_name, appId }, chats: await feishuChats(api) }
}
