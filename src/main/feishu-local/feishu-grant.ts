import type { BotController } from '../bots/bot-controller'
import { BOT_MAX_MEMBERS, type BotMember } from '../../shared/bot-types'
import { feishuMembersOf } from '../../shared/bots/feishu-members'
import type { Binding } from './feishu-binding'
import type { FeishuMessage } from './feishu-message'
import { feishuChatPeople } from './feishu-people'
import type { FeishuTransport } from './feishu-transport'

/** `/grant @someone` lets those in this group ask the bot, `/grant all` the whole group, and
 *  `/grant p2p @someone` also lets them message it privately. The owner's, in a group, only.
 *  Returns what to answer. */
export async function grantFeishu(
  runtime: { bots: Pick<BotController, 'list' | 'update'> },
  api: () => Promise<Pick<FeishuTransport, 'request'>>,
  b: Binding,
  m: FeishuMessage,
  argument: string
): Promise<string> {
  if (m.sender_id !== b.owner) {
    return '只有机器人的所有者可以授权。'
  }
  if (m.chat_type !== 'group') {
    return '请在群里使用 /grant。'
  }
  const bot = runtime.bots.list().find((entry) => entry.id === b.bot)
  if (!bot) {
    return '这个机器人已被移除，无法授权。'
  }
  const direct = /^p2p(?:\s+|$)/i.test(argument)
  const rest = direct ? argument.replace(/^p2p\s*/i, '') : argument
  let people: { id: string; name: string }[]
  if (/^all$/i.test(rest)) {
    if (direct) {
      return '私聊权限需要逐个授权：/grant p2p @某人'
    }
    try {
      people = await feishuChatPeople(await api(), m.chat_id)
    } catch {
      return '读取群成员失败：请确认机器人已获得查看群成员的权限。'
    }
  } else {
    // The bot's own mention is gone from the text by now; whoever is still mentioned is a target.
    people = (m.mentions ?? [])
      .filter((mention) => mention.id && m.content.includes(mention.key))
      .map((mention) => ({ id: mention.id, name: mention.name || mention.id }))
  }
  people = people.filter((person) => person.id !== b.owner)
  if (people.length === 0) {
    return '用法：/grant @某人 授权在群里提问，/grant all 授权全群，/grant p2p @某人 另授权私聊。'
  }
  const listed = feishuMembersOf(bot.members, b.app)
  const fresh = people.filter((person) => !listed.some((entry) => entry.id === person.id))
  const room = Math.max(0, BOT_MAX_MEMBERS - bot.members.length)
  const added: BotMember[] = fresh.slice(0, room).map((person) => ({
    id: person.id,
    name: person.name,
    source: 'feishu-local',
    workspaceId: b.app,
    ...(direct ? { direct: true as const } : {})
  }))
  const upgrades = direct
    ? listed.filter((entry) => !entry.direct && people.some((person) => person.id === entry.id))
    : []
  if (added.length > 0 || upgrades.length > 0) {
    await runtime.bots.update(b.bot, {
      removeMembers: upgrades.map((entry) => ({
        id: entry.id,
        source: 'feishu-local',
        workspaceId: b.app
      })),
      addMembers: [...added, ...upgrades.map((entry) => ({ ...entry, direct: true as const }))]
    })
    console.info('[bots] person added to Who can ask', {
      botId: b.bot,
      source: 'feishu-local',
      via: 'grant command',
      count: added.length + upgrades.length,
      direct
    })
  }
  const granted = [...added, ...upgrades]
  const names = (entries: readonly { name: string }[]) =>
    entries.map((entry) => entry.name).join('、')
  const lines: string[] = []
  if (granted.length > 0) {
    lines.push(direct ? `已授权私聊：${names(granted)}` : `已授权在群里提问：${names(granted)}`)
  }
  const over = fresh.slice(room)
  if (over.length > 0) {
    lines.push(`机器人最多可有 ${BOT_MAX_MEMBERS} 位提问者，未能授权：${names(over)}`)
  }
  const already = people.filter((person) => !fresh.some((entry) => entry.id === person.id))
  if (already.length > 0) {
    lines.push(`已有权限：${names(already)}`)
  }
  return lines.join('\n')
}
