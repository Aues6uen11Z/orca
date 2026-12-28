import { errorMessage } from '#shared/errors/error-message'
import type { BotMember } from '#shared/bot-types'
import { LARK_ALL_MEMBERS, LARK_DIRECT_SOURCE } from '#shared/bots/lark-members'
import type { LarkCommandDeps, LarkCommandInput } from './lark-command-types'
import type { LarkMessageMention } from './lark-ws-events'

function mentionedTargets(
  mentions: readonly LarkMessageMention[],
  rest: string,
  app: LarkCommandInput['app']
): { targets: { id: string; name: string }[]; leftover: string } {
  const targets = new Map<string, { id: string; name: string }>()
  let leftover = rest
  for (const mention of mentions) {
    const id = mention.openId
    if (!id || !/^ou_[a-zA-Z0-9_-]+$/.test(id) || id === app.botOpenId || id === app.ownerOpenId) {
      continue
    }
    const byKey = mention.key && rest.includes(mention.key)
    const display = mention.name ? `@${mention.name}` : null
    const byName = display ? rest.includes(display) : false
    if (!byKey && !byName) {
      continue
    }
    targets.set(id, { id, name: mention.name || id })
    if (byKey) {
      leftover = leftover.replaceAll(mention.key, '')
    }
    if (display) {
      leftover = leftover.replaceAll(display, '')
    }
  }
  return { targets: [...targets.values()], leftover: leftover.trim() }
}

export async function grantLark(
  deps: LarkCommandDeps,
  input: LarkCommandInput,
  argument: string,
  revoke: boolean
): Promise<string> {
  const { app, bot, event, isGroup } = input
  if (!app.ownerOpenId || event.senderOpenId !== app.ownerOpenId || event.senderType !== 'user') {
    return '只有机器人的所有者可以授权或撤销授权。'
  }
  const direct = /^p2p(?:\s+|$)/i.test(argument)
  if (!direct && !isGroup) {
    return '群聊权限请在群里使用 /grant 或 /revoke；私聊权限可用 /grant p2p @某人 或 /revoke p2p @某人。'
  }
  const rest = direct ? argument.replace(/^p2p\s*/i, '') : argument
  const all = /^all$/i.test(rest)
  const { targets, leftover } = mentionedTargets(event.mentions, rest, app)
  if ((all && (direct || targets.length)) || (!all && (!targets.length || leftover))) {
    return '用法：/grant @某人 授权本群，/grant all 授权全群，/grant p2p @某人 授权私聊。撤销用 /revoke。'
  }
  try {
    if (!direct && !all && !revoke) {
      const client = deps.getClient(app.appId)
      if (!client) {
        return '授权未更改：机器人未连接。'
      }
      const roster = await client.listChatMembers(event.chatId, { pageSize: 100 })
      if (targets.some((target) => !roster.items.some((person) => person.openId === target.id))) {
        return '只能授权当前群里的成员。'
      }
    }
    const source = direct ? LARK_DIRECT_SOURCE : 'lark'
    const inScope = (member: BotMember): boolean =>
      direct
        ? member.workspaceId === app.appId &&
          (member.source === LARK_DIRECT_SOURCE ||
            (member.source === 'lark' && member.direct === true && !member.chatId))
        : member.source === 'lark' &&
          member.workspaceId === app.appId &&
          member.chatId === event.chatId
    await deps.updateBot(bot.id, (saved) => {
      const listed = saved.members.filter(inScope)
      if (revoke && !all && !direct && listed.some((person) => person.id === LARK_ALL_MEMBERS)) {
        throw new Error('本群已全员授权，先用 /revoke all 撤销全员权限，再按人授权。')
      }
      if (revoke) {
        return {
          members: saved.members.filter(
            (member) =>
              !inScope(member) || (!all && !targets.some((person) => person.id === member.id))
          )
        }
      }
      const people = all ? [{ id: LARK_ALL_MEMBERS, name: event.chatId }] : targets
      return {
        addMembers: people.map((person) => ({
          ...person,
          source,
          workspaceId: app.appId,
          ...(!direct ? { chatId: event.chatId } : {})
        }))
      }
    })
    return `${revoke ? '已撤销' : '已授权'}${direct ? '私聊权限' : '本群提问权限'}：${
      all ? '全群成员' : targets.map((person) => person.name).join('、')
    }`
  } catch (error) {
    return `授权未更改：${errorMessage(error)}`
  }
}
