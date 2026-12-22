import type { BotMember } from '../bot-types'

const botMemberSource = (member: Pick<BotMember, 'source'>): string => member.source ?? 'slack'

export const LARK_DIRECT_SOURCE = 'lark-p2p'
export const LARK_ALL_MEMBERS = 'all'
export type LarkPlace = { chatId: string; privateChat: boolean }

export const larkGroupMembersOf = (
  members: readonly BotMember[],
  appId: string,
  chatId: string
): BotMember[] =>
  members.filter(
    (m) => botMemberSource(m) === 'lark' && m.workspaceId === appId && m.chatId === chatId
  )

export const larkDirectMembersOf = (members: readonly BotMember[], appId: string): BotMember[] =>
  members.filter(
    (m) =>
      m.workspaceId === appId &&
      (botMemberSource(m) === LARK_DIRECT_SOURCE ||
        (botMemberSource(m) === 'lark' && m.direct === true))
  )

export const larkMembersOf = (members: readonly BotMember[], appId: string): BotMember[] =>
  members.filter(
    (m) =>
      m.workspaceId === appId &&
      (botMemberSource(m) === 'lark' || botMemberSource(m) === LARK_DIRECT_SOURCE)
  )

const legacyLarkMember = (m: BotMember): boolean =>
  botMemberSource(m) === 'lark' && !m.chatId && m.direct !== true && m.kind !== 'group'

export function larkSenderRole(
  members: readonly BotMember[],
  appId: string,
  sender: string,
  place: LarkPlace
): 'member' | null {
  const allowed = place.privateChat
    ? larkDirectMembersOf(members, appId)
    : larkGroupMembersOf(members, appId, place.chatId)
  if (allowed.some((m) => m.id === sender)) {
    return 'member'
  }
  if (!place.privateChat && allowed.some((m) => m.id === LARK_ALL_MEMBERS)) {
    return 'member'
  }
  return members.some((m) => m.workspaceId === appId && m.id === sender && legacyLarkMember(m))
    ? 'member'
    : null
}

export function larkAsker(
  app: { appId: string; ownerOpenId?: string | null },
  members: readonly BotMember[],
  sender: string | null,
  place: LarkPlace
): { userId: string; role: 'owner' | 'member'; name?: string } | null {
  if (!app.ownerOpenId || !sender) {
    return null
  }
  if (sender === app.ownerOpenId) {
    return { userId: sender, role: 'owner' }
  }
  if (!larkSenderRole(members, app.appId, sender, place)) {
    return null
  }
  const allowed = place.privateChat
    ? larkDirectMembersOf(members, app.appId)
    : larkGroupMembersOf(members, app.appId, place.chatId)
  const member =
    allowed.find((m) => m.id === sender) ??
    members.find((m) => m.workspaceId === app.appId && m.id === sender && legacyLarkMember(m))
  return { userId: sender, role: 'member', ...(member?.name ? { name: member.name } : {}) }
}
