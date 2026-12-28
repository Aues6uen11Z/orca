import { createHash } from 'node:crypto'
import { buildAnswerCard } from './lark-cards'
import type { LarkRestClient } from './lark-rest-client'
import type { LarkPostPlaces } from '#shared/bots/lark-post'

export class LarkPostRefused extends Error {
  constructor(readonly reason: 'invalid_request' | 'not_in_group' | 'ambiguous' | 'not_connected') {
    super(reason)
  }
}

export class LarkPostFailed extends Error {
  constructor(readonly code: number | null) {
    super(`Feishu post failed (${code ?? 'no answer'})`)
  }
}

const OPEN_ID = /^ou_[a-zA-Z0-9_-]{1,120}$/

async function listAllChats(client: LarkRestClient): Promise<{ chatId: string; name: string }[]> {
  const chats: { chatId: string; name: string }[] = []
  let pageToken: string | undefined
  for (let page = 0; page < 5; page += 1) {
    const res = await client.listChats({ pageSize: 100, pageToken })
    chats.push(
      ...res.items.map((chat) => ({ chatId: chat.chatId, name: chat.name || chat.chatId }))
    )
    if (!res.hasMore || !res.pageToken) {
      break
    }
    pageToken = res.pageToken
  }
  return chats
}

export function larkPostChat(
  chats: readonly { chatId: string; name: string }[],
  target: string
): { chatId: string; name: string } | 'not_in_group' | 'ambiguous' {
  const wanted = target.trim()
  const byId = chats.find((chat) => chat.chatId === wanted)
  if (byId) {
    return byId
  }
  const named = chats.filter((chat) => chat.name.toLocaleLowerCase() === wanted.toLocaleLowerCase())
  return named.length > 1 ? 'ambiguous' : (named[0] ?? 'not_in_group')
}

async function postPlace(
  client: LarkRestClient,
  ownerOpenId: string | undefined,
  target: string
): Promise<{
  place: string
  receiveIdType: 'open_id' | 'chat_id'
  receive: string
  label: string
}> {
  const wanted = target.trim()
  if (wanted === 'me') {
    if (!ownerOpenId) {
      throw new LarkPostRefused('not_connected')
    }
    return {
      place: wanted,
      receiveIdType: 'open_id',
      receive: ownerOpenId,
      label: 'private chat with the owner'
    }
  }
  if (OPEN_ID.test(wanted)) {
    return { place: wanted, receiveIdType: 'open_id', receive: wanted, label: wanted }
  }
  const chat = larkPostChat(await listAllChats(client), wanted)
  if (typeof chat === 'string') {
    throw new LarkPostRefused(chat)
  }
  return {
    place: chat.chatId,
    receiveIdType: 'chat_id',
    receive: chat.chatId,
    label: chat.name || chat.chatId
  }
}

export async function postLarkMessage(
  client: LarkRestClient,
  appId: string,
  ownerOpenId: string | undefined,
  target: string,
  text: string,
  postId: string
): Promise<{ place: string; label: string; messageId: string }> {
  const place = await postPlace(client, ownerOpenId, target)
  const uuid = createHash('sha256')
    .update(JSON.stringify([appId, 'post', place.receive, postId]))
    .digest('hex')
    .slice(0, 48)
  try {
    const sent = await client.sendMessage({
      receiveIdType: place.receiveIdType,
      receiveId: place.receive,
      msgType: 'interactive',
      content: await buildAnswerCard({ markdown: text }),
      uuid
    })
    return { place: place.place, label: place.label, messageId: sent.messageId }
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error && typeof error.code === 'number'
        ? error.code
        : null
    throw new LarkPostFailed(code)
  }
}

export async function larkPostPlaces(
  client: LarkRestClient,
  appId: string
): Promise<LarkPostPlaces> {
  const bot = await client.getBotInfo()
  const chats = await listAllChats(client)
  return {
    bot: { name: bot.appName || appId, appId },
    chats: chats.map((chat) => ({ chat_id: chat.chatId, name: chat.name }))
  }
}
