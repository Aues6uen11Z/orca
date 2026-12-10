import { expect, it } from 'vitest'
import { applyBotUpdates, type BotHostUpdates } from '../../shared/rpc-contract/bots-params'
import { feishuAsker } from '../../shared/bots/feishu-members'
import { BotSchema } from '../../shared/bot-types'
import type { BotController } from '../bots/bot-controller'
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
  let saved = bot
  return {
    bots: {
      list: () => [saved],
      update: async (_id: string, edit: Parameters<BotController['update']>[1]) => {
        const update: BotHostUpdates | null = typeof edit === 'function' ? edit(saved) : edit
        if (update) {
          saved = BotSchema.parse(JSON.parse(JSON.stringify(applyBotUpdates(saved, update))))
        }
        return saved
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

it('persists group rules and private access separately, and revokes without crossing scopes', async () => {
  const app = runtime()
  const api = async () => members
  const allowed = (sender: string, chatId: string, privateChat = false) =>
    Boolean(feishuAsker(b, app.bots.list()[0].members, sender, { chatId, privateChat }))
  expect(await grantFeishu(app, api, b, group('ou_listed', '/grant all'), 'all')).toContain(
    '所有者'
  )
  expect(allowed('ou_listed', 'oc_group')).toBe(false)
  await grantFeishu(app, api, b, group('ou_owner', '/grant all'), 'all')
  expect(allowed('ou_new', 'oc_group')).toBe(true)
  expect(allowed('ou_future_member', 'oc_group')).toBe(true)
  expect(allowed('ou_new', 'oc_other')).toBe(false)
  expect(allowed('ou_new', 'oc_dm', true)).toBe(false)
  const mention = { id: 'ou_new', key: '@_user_2', name: 'New' }
  await grantFeishu(
    app,
    api,
    b,
    group('ou_owner', '/grant p2p @_user_2', [mention]),
    'p2p @_user_2'
  )
  expect(allowed('ou_new', 'oc_dm', true)).toBe(true)
  await grantFeishu(app, api, b, group('ou_owner', '/revoke all'), 'all', true)
  expect(allowed('ou_new', 'oc_group')).toBe(false)
  expect(allowed('ou_new', 'oc_dm', true)).toBe(true)
  await grantFeishu(app, api, b, group('ou_owner', '/grant @_user_2', [mention]), '@_user_2')
  expect(allowed('ou_new', 'oc_group')).toBe(true)
  await grantFeishu(
    app,
    api,
    b,
    group('ou_owner', '/revoke p2p @_user_2', [mention]),
    'p2p @_user_2',
    true
  )
  expect(allowed('ou_new', 'oc_group')).toBe(true)
  expect(allowed('ou_new', 'oc_dm', true)).toBe(false)
  expect(allowed('ou_owner', 'oc_dm', true)).toBe(true)
})

it('lets only the owner manage bot-wide private access from a private chat', async () => {
  const app = runtime()
  const api = async () => {
    throw new Error('Private grants have no group roster')
  }
  const mention = { id: 'ou_new', key: '@_user_2', name: 'New' }
  const dm = (sender: string, text: string): FeishuMessage => ({
    ...group(sender, text, [mention]),
    chat_type: 'p2p',
    chat_id: 'oc_dm'
  })
  const allowed = (chatId: string, privateChat: boolean) =>
    Boolean(feishuAsker(b, app.bots.list()[0].members, 'ou_new', { chatId, privateChat }))

  await grantFeishu(app, api, b, dm('ou_listed', '/grant p2p @_user_2'), 'p2p @_user_2')
  expect(allowed('oc_dm', true)).toBe(false)
  await grantFeishu(app, api, b, dm('ou_owner', '/grant @_user_2'), '@_user_2')
  expect(allowed('oc_dm', true)).toBe(false)
  expect(allowed('oc_dm', false)).toBe(false)

  await grantFeishu(app, api, b, dm('ou_owner', '/grant p2p @_user_2'), 'p2p @_user_2')
  expect(allowed('oc_dm', true)).toBe(true)
  expect(allowed('oc_other_dm', true)).toBe(true)
  expect(allowed('oc_group', false)).toBe(false)

  await grantFeishu(app, api, b, dm('ou_listed', '/revoke p2p @_user_2'), 'p2p @_user_2', true)
  expect(allowed('oc_dm', true)).toBe(true)
  await grantFeishu(app, api, b, dm('ou_owner', '/revoke p2p @_user_2'), 'p2p @_user_2', true)
  expect(allowed('oc_dm', true)).toBe(false)
  expect(allowed('oc_other_dm', true)).toBe(false)
  expect(allowed('oc_group', false)).toBe(false)
})
