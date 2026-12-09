import { expect, it } from 'vitest'
import { grantFeishu } from './feishu-grant'
import type { Bot, BotMember } from '../../shared/bot-types'
import type { FeishuMessage } from './feishu-message'

const b = {
  account: 'a',
  bot: 'bot',
  app: 'cli_test',
  owner: 'ou_owner',
  chat: 'oc_dm',
  pairedAt: 1
}
const listed: BotMember = {
  id: 'ou_listed',
  name: 'Listed',
  source: 'feishu-local',
  workspaceId: 'cli_test'
}
const group = (
  sender: string,
  text: string,
  mentions: FeishuMessage['mentions'] = []
): FeishuMessage => ({
  chat_type: 'group',
  message_type: 'text',
  create_time: '1800000000000',
  message_id: 'om_grant',
  event_id: 'grant',
  sender_id: sender,
  chat_id: 'oc_group',
  content: text,
  mentions
})

function runtime() {
  const bot: Bot = {
    id: 'bot',
    name: 'Bot',
    hostId: 'local',
    folder: 'bot',
    folderWorkspaceId: 'fw-1',
    agent: 'claude',
    avatar: null,
    paused: false,
    permissionMode: 'ask',
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [listed],
    slack: null,
    chatSessionId: null,
    linear: null,
    github: null,
    createdAt: 1,
    updatedAt: 1
  }
  const updates: unknown[] = []
  return {
    updates,
    bots: {
      list: () => [bot],
      update: async (_id: string, edit: Record<string, unknown>) => {
        updates.push(edit)
        return bot
      }
    }
  }
}
const members = {
  request: async () => ({
    data: {
      items: [
        { member_id: 'ou_owner', member_id_type: 'open_id', name: 'Owner' },
        { member_id: 'ou_listed', member_id_type: 'open_id', name: 'Listed' },
        { member_id: 'ou_new', member_id_type: 'open_id', name: 'New' },
        { member_id: 'ou_agent', member_id_type: 'open_id', name: 'Agent', is_agent: true }
      ],
      has_more: false
    }
  })
}

it('grants only by the owner, in a group, on the bot’s own app', async () => {
  const api = async () => members
  const refused = runtime()
  expect(await grantFeishu(refused, api, b, group('ou_listed', '/grant all'), 'all')).toContain(
    '所有者'
  )
  expect(
    await grantFeishu(
      refused,
      api,
      b,
      { ...group('ou_owner', '/grant all'), chat_type: 'p2p' },
      'all'
    )
  ).toContain('请在群里')
  expect(refused.updates).toEqual([])

  const all = runtime()
  const answer = await grantFeishu(all, api, b, group('ou_owner', '/grant all'), 'all')
  expect(all.updates).toEqual([
    {
      removeMembers: [],
      addMembers: [
        { id: 'ou_new', name: 'New', source: 'feishu-local', workspaceId: 'cli_test' },
        { id: 'ou_agent', name: 'Agent', source: 'feishu-local', workspaceId: 'cli_test' }
      ]
    }
  ])
  expect(answer).toContain('New、Agent')
  expect(answer).toContain('已有权限：Listed')

  const direct = runtime()
  const mention = { id: 'ou_listed', key: '@_user_2', name: 'Listed' }
  expect(
    await grantFeishu(
      direct,
      api,
      b,
      group('ou_owner', '/grant p2p @_user_2', [mention]),
      'p2p @_user_2'
    )
  ).toContain('已授权私聊：Listed')
  expect(direct.updates).toEqual([
    {
      removeMembers: [{ id: 'ou_listed', source: 'feishu-local', workspaceId: 'cli_test' }],
      addMembers: [{ ...listed, direct: true }]
    }
  ])
  // A mention of the bot itself, already cut from the text, grants nobody.
  const botMention = { id: 'ou_bot', key: '@_user_1', name: 'Bot' }
  expect(
    await grantFeishu(runtime(), api, b, group('ou_owner', '/grant', [botMention]), '')
  ).toContain('用法')
})
