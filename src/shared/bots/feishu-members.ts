import type { BotMember } from '../bot-types'

/** Same rule as bot-types' botMemberSource, kept local so worker-hosted Feishu stores stay light. */
const botMemberSource = (member: Pick<BotMember, 'source'>): string => member.source ?? 'slack'

export const FEISHU_DIRECT_SOURCE = 'feishu-local-p2p'
export const FEISHU_ALL_MEMBERS = 'all'
export type FeishuPlace = { chatId: string; privateChat: boolean }

export const feishuMembersOf = (
  members: readonly BotMember[],
  appId: string,
  chatId?: string
): BotMember[] =>
  members.filter((m) =>
    chatId
      ? botMemberSource(m) === 'feishu-local' && m.workspaceId === appId && m.chatId === chatId
      : m.workspaceId === appId &&
        (botMemberSource(m) === FEISHU_DIRECT_SOURCE ||
          (botMemberSource(m) === 'feishu-local' && m.direct === true))
  )

export function feishuAsker(
  binding: { app: string; owner: string | null },
  members: readonly BotMember[],
  sender: string | null,
  place: FeishuPlace
): { userId: string; role: 'owner' | 'member'; name?: string } | null {
  if (!binding.owner || !sender) {
    return null
  }
  if (sender === binding.owner) {
    return { userId: sender, role: 'owner' }
  }
  const allowed = feishuMembersOf(
    members,
    binding.app,
    place.privateChat ? undefined : place.chatId
  )
  const member = allowed.find((m) => m.id === sender)
  if (!member && (place.privateChat || !allowed.some((m) => m.id === FEISHU_ALL_MEMBERS))) {
    return null
  }
  return { userId: sender, role: 'member', ...(member?.name ? { name: member.name } : {}) }
}
