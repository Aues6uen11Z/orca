import type { BotController } from '../bots/bot-controller'
import type { BotMember } from '../../shared/bot-types'
import { botMemberSource } from '../../shared/bot-types'
import {
  FEISHU_ALL_MEMBERS,
  FEISHU_DIRECT_SOURCE,
  feishuMembersOf
} from '../../shared/bots/feishu-members'
import type { Binding } from './feishu-binding'
import type { FeishuMessage } from './feishu-message'
import type { FeishuTransport } from './feishu-transport'
import { feishuChatPeople } from './feishu-people'

export async function grantFeishu(
  runtime: { bots: Pick<BotController, 'list' | 'update'> },
  api: () => Promise<Pick<FeishuTransport, 'request'>>,
  b: Binding,
  m: FeishuMessage,
  argument: string,
  revoke = false
): Promise<string> {
  if (m.sender_id !== b.owner || m.sender_type === 'bot') {
    return '只有机器人的所有者可以授权或撤销授权。'
  }
  const direct = /^p2p(?:\s+|$)/i.test(argument)
  if (!direct && m.chat_type !== 'group') {
    return '群聊权限请在群里使用 /grant 或 /revoke；私聊权限可用 /grant p2p @某人 或 /revoke p2p @某人。'
  }
  const rest = direct ? argument.replace(/^p2p\s*/i, '') : argument
  const all = /^all$/i.test(rest)
  const targets = [
    ...new Map(
      (m.mentions ?? [])
        .filter((mention) => /^ou_[a-zA-Z0-9_-]+$/.test(mention.id) && rest.includes(mention.key))
        .map((mention) => [mention.id, { id: mention.id, name: mention.name || mention.id }])
    ).values()
  ].filter((person) => person.id !== b.owner)
  const leftover = targets
    .reduce((text, person) => {
      const mention = m.mentions?.find((entry) => entry.id === person.id)
      return mention ? text.replaceAll(mention.key, '') : text
    }, rest)
    .trim()
  if ((all && (direct || targets.length)) || (!all && (!targets.length || leftover))) {
    return '用法：/grant @某人 授权本群，/grant all 授权全群，/grant p2p @某人 授权私聊。撤销用 /revoke。'
  }
  try {
    if (!direct && !all && !revoke) {
      const roster = await feishuChatPeople(await api(), m.chat_id)
      if (targets.some((target) => !roster.members.some((person) => person.id === target.id))) {
        return '只能授权当前群里的成员。'
      }
    }
    await runtime.bots.update(b.bot, (bot) => {
      const listed = feishuMembersOf(bot.members, b.app, direct ? undefined : m.chat_id)
      if (revoke && !all && !direct && listed.some((person) => person.id === FEISHU_ALL_MEMBERS)) {
        throw new Error('本群已全员授权，先用 /revoke all 撤销全员权限，再按人授权。')
      }
      const source = direct ? FEISHU_DIRECT_SOURCE : 'feishu-local'
      const inScope = (member: BotMember): boolean =>
        direct
          ? member.workspaceId === b.app &&
            (botMemberSource(member) === source ||
              (botMemberSource(member) === 'feishu-local' &&
                member.direct === true &&
                !member.chatId))
          : botMemberSource(member) === source &&
            member.workspaceId === b.app &&
            member.chatId === m.chat_id
      if (revoke) {
        return {
          members: bot.members.filter(
            (member) =>
              !inScope(member) || (!all && !targets.some((person) => person.id === member.id))
          )
        }
      }
      const people = all ? [{ id: FEISHU_ALL_MEMBERS, name: m.chat_id }] : targets
      return {
        addMembers: people.map((person) => ({
          ...person,
          source,
          workspaceId: b.app,
          ...(!direct ? { chatId: m.chat_id } : {})
        }))
      }
    })
    console.info('[feishu] access changed', {
      botId: b.bot,
      chatId: direct ? null : m.chat_id,
      direct,
      revoke,
      all
    })
    return `${revoke ? '已撤销' : '已授权'}${direct ? '私聊权限' : '本群提问权限'}：${all ? '全群成员' : targets.map((person) => person.name).join('、')}`
  } catch (error) {
    return `授权未更改：${error instanceof Error ? error.message : String(error)}`
  }
}
