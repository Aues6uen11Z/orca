import { dmKey, type Binding } from './feishu-binding'
import type { BotMember } from '../../shared/bot-types'
import { feishuAsker } from '../../shared/bots/feishu-members'
import type { FeishuAdmissions } from './feishu-admissions'
import type { FeishuCardStore } from './feishu-card-store'
import type { FeishuStore } from './feishu-store-ops'
import { cardData } from './feishu-card-data'

export function claimFeishuControl(
  cards: FeishuCardStore,
  admissions: FeishuAdmissions,
  b: Binding,
  members: readonly BotMember[],
  actor: string,
  message: string,
  chat: string,
  option: string,
  question?: string
) {
  const parent = cards.byMessage(b.account, message, chat)
  if (!parent) {
    return null
  }
  const route = admissions.route(b.account, parent.original)
  if (!feishuAsker(b, members, actor, { chatId: chat, privateChat: !route?.group })) {
    return null
  }
  const control = question ? cards.get(b.account, question) : parent
  if (!control || control.external !== parent.external || control.chat !== chat) {
    return null
  }
  const data = cardData.parse(JSON.parse(control.body))
  const allowed = data.ownerOnly ? b.owner : admissions.sender(b.account, parent.original)
  if (actor !== allowed) {
    return null
  }
  return cards.claim(b.account, message, chat, option, question)
}

/** Whether `mid` is a message of this chat from someone the bot answers there. */
export async function feishuReplyAllowed(
  inbox: Pick<FeishuStore, 'messageRoute' | 'sender'>,
  bots: readonly { id: string; paused: boolean; members: readonly BotMember[] }[],
  b: Binding,
  external: string,
  mid: string
): Promise<boolean> {
  const route = await inbox.messageRoute(b.account, mid)
  if (route ? route.external !== external : dmKey(b).externalId !== external) {
    return false
  }
  const sender = await inbox.sender(b.account, mid)
  const bot = bots.find((entry) => entry.id === b.bot && !entry.paused)
  // A lane the owner did not open in a group is someone's private chat, which takes their direct grant.
  return Boolean(
    bot &&
    feishuAsker(b, bot.members, sender, {
      chatId: route?.chat ?? b.chat!,
      privateChat: !route?.group
    })
  )
}
