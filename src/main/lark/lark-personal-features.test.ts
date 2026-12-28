import { describe, expect, it } from 'vitest'
import type { Bot, BotMember } from '#shared/bot-types'
import { applyBotUpdates, type BotHostUpdates } from '#shared/rpc-contract/bots-params'
import {
  LARK_ALL_MEMBERS,
  LARK_DIRECT_SOURCE,
  larkAsker,
  larkSenderRole
} from '#shared/bots/lark-members'
import type { BotEdit } from '../bots/core/bot-controller-store'
import { makeTestBot } from '../bots/core/bot.test-fixture'
import { LocalConnectorAdmission } from '../local-connectors/admission'
import { larkAppSettings } from './lark-app-settings'
import { LarkCommands, larkHelp, readLarkCommand } from './lark-commands'
import type { LarkAppCredential } from './lark-credential-store'
import { larkGroupContainerId, larkConversationExternalId } from './lark-message-text'
import { larkPostChat } from './lark-post'
import { LarkRouter, type LarkRoutedMessage } from './lark-router'
import { LarkStateStore } from './lark-state-store'
import {
  askedInThread,
  leaveEligibleBatch
} from '../external-conversations/external-conversation-leave-eligibility'
import { openOrReuseLarkContainer } from './lark-topic-turn'
import { deliverLarkMessage, resolveLarkDeliveryTarget } from './lark-bridge-delivery'
import { openLarkMessageTurn } from './lark-status-cards'
import type { LarkInboundMessageEvent } from './lark-ws-events'

const APP = 'cli_a1b2c3d4e5f60001'

const app = (overrides: Partial<LarkAppCredential> = {}): LarkAppCredential => ({
  appId: APP,
  appSecret: 'sec',
  region: 'feishu',
  botId: 'bot-scout',
  ownerOpenId: 'ou_owner',
  botOpenId: 'ou_bot',
  botName: 'Scout',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides
})

const member = (id: string, extra: Partial<BotMember> = {}): BotMember => ({
  id,
  name: id,
  source: 'lark',
  workspaceId: APP,
  ...extra
})

function admissionFor(bot: Bot) {
  const admission = new LocalConnectorAdmission('lark')
  const evaluate = (
    sender: string,
    place: { kind: 'dm'; chatId: string } | { kind: 'group'; chatId: string; threadId?: string },
    mentioned = place.kind === 'group'
  ) =>
    admission.evaluate(bot, 'ou_owner', {
      accountId: APP,
      place,
      author: { id: sender },
      text: 'hi',
      mentioned
    })
  return { evaluate }
}

describe('Lark scoped private/group permissions', () => {
  const bot = makeTestBot({
    id: 'bot-scout',
    name: 'Scout',
    members: [
      member('ou_sam', { name: 'Sam', chatId: 'oc_group' }),
      member('ou_dana', { name: 'Dana', source: LARK_DIRECT_SOURCE }),
      member(LARK_ALL_MEMBERS, { name: 'All', chatId: 'oc_all' })
    ]
  })

  it('keeps group and private grants separate and scopes all-members to its group', () => {
    const { evaluate } = admissionFor(bot)
    expect(evaluate('ou_sam', { kind: 'dm', chatId: 'oc_dm' }).kind).toBe('notice')
    expect(evaluate('ou_dana', { kind: 'dm', chatId: 'oc_dm' })).toMatchObject({
      kind: 'admit',
      role: 'member'
    })
    expect(evaluate('ou_sam', { kind: 'group', chatId: 'oc_group' })).toMatchObject({
      kind: 'admit',
      role: 'member'
    })
    expect(evaluate('ou_sam', { kind: 'group', chatId: 'oc_other' }).kind).toBe('notice')
    expect(evaluate('ou_dana', { kind: 'group', chatId: 'oc_group' }).kind).toBe('notice')
    expect(evaluate('ou_stranger', { kind: 'group', chatId: 'oc_all' })).toMatchObject({
      kind: 'admit',
      role: 'member'
    })
    expect(evaluate('ou_stranger', { kind: 'group', chatId: 'oc_group' }).kind).toBe('notice')
    expect(evaluate('ou_owner', { kind: 'dm', chatId: 'oc_dm' })).toMatchObject({
      kind: 'admit',
      role: 'owner'
    })
    expect(
      larkSenderRole(bot.members, APP, 'ou_sam', { chatId: 'oc_group', privateChat: false })
    ).toBe('member')
    expect(
      larkSenderRole(bot.members, APP, 'ou_sam', { chatId: 'oc_dm', privateChat: true })
    ).toBeNull()
    expect(
      larkAsker(app(), bot.members, 'ou_dana', { chatId: 'oc_dm', privateChat: true })
    ).toEqual({ userId: 'ou_dana', role: 'member', name: 'Dana' })
  })
})

describe('Lark group conversation mode and default model settings', () => {
  it('reads per-app settings from the bot record and resolves the shared group container', async () => {
    const bot = makeTestBot({
      id: 'bot-scout',
      name: 'Scout',
      larkApps: [
        {
          appId: APP,
          region: 'feishu',
          defaultModel: 'gpt-5',
          groupConversationMode: 'shared'
        }
      ]
    })
    expect(larkAppSettings([bot], APP)).toEqual({
      defaultModel: 'gpt-5',
      groupConversationMode: 'shared'
    })
    const routed = {
      app: app(),
      bot,
      event: {
        appId: APP,
        messageId: 'om_1',
        chatId: 'oc_group',
        chatType: 'group',
        msgType: 'text',
        content: JSON.stringify({ text: '@_user_1 hi' }),
        senderOpenId: 'ou_owner',
        senderType: 'user',
        mentions: []
      },
      text: 'hi',
      role: 'owner',
      isGroup: true,
      teammateContext: []
    } satisfies LarkRoutedMessage
    const shared = await openOrReuseLarkContainer({
      routed,
      stateStore: new LarkStateStore(':memory:'),
      groupConversationMode: 'shared',
      now: 1
    })
    expect(shared).toMatchObject({
      containerId: larkGroupContainerId('oc_group'),
      replyToMessageId: 'om_1',
      replyInThread: false,
      existingThread: null
    })
    const target = resolveLarkDeliveryTarget(
      new LarkStateStore(':memory:'),
      () => 'Scout',
      APP,
      larkConversationExternalId(APP, shared.containerId)
    )
    expect(target).toEqual({
      appId: APP,
      botName: 'Scout',
      chatId: 'oc_group',
      isGroup: true,
      replyInThread: false
    })
    const calls: { messageId: string; replyInThread?: boolean }[] = []
    const client = {
      replyMessage: async (input: { messageId: string; replyInThread?: boolean }) => {
        calls.push(input)
        return { messageId: 'om_reply' }
      }
    }
    await deliverLarkMessage(
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only replyMessage
      client as never,
      { ...target!, replyToMessageId: shared.replyToMessageId },
      'interactive',
      { schema: '2.0' }
    )
    expect(calls).toEqual([expect.objectContaining({ messageId: 'om_1', replyInThread: false })])
    const slot = await openLarkMessageTurn(
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only open
      {
        open: async (input: { meta: unknown }) => ({
          active: true,
          statusRef: undefined,
          meta: input.meta
        })
      } as never,
      new LarkStateStore(':memory:'),
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: shared group returns before using the client
      {} as never,
      routed,
      larkConversationExternalId(APP, shared.containerId),
      undefined,
      shared.replyToMessageId,
      shared.replyInThread
    )
    expect(slot.meta).toMatchObject({ replyToMessageId: 'om_1', replyInThread: false })
  })
})

describe('Lark commands and post helpers', () => {
  it('parses commands, omits lark-login from help, and grants scoped access', async () => {
    expect(readLarkCommand('/grant p2p @_user_2')).toEqual({
      name: 'grant',
      argument: 'p2p @_user_2'
    })
    expect(larkHelp(true, true)).toContain('/grant')
    expect(larkHelp(true, true)).not.toContain('/lark-login')
    let saved = makeTestBot({
      id: 'bot-scout',
      name: 'Scout',
      larkApps: [{ appId: APP, region: 'feishu' }]
    })
    const updates: BotHostUpdates[] = []
    const updateBot = async (_id: string, edit: BotEdit) => {
      const update = typeof edit === 'function' ? edit(saved) : edit
      if (update) {
        updates.push(update)
        saved = applyBotUpdates(saved, update)
      }
      return saved
    }
    const replies: string[] = []
    const client = {
      listChatMembers: async () => ({
        items: [
          { openId: 'ou_owner', name: 'Owner' },
          { openId: 'ou_new', name: 'New' }
        ],
        hasMore: false
      }),
      replyMessage: async (input: { content: string }) => {
        replies.push(JSON.parse(input.content).text)
        return { messageId: 'om_reply' }
      }
    }
    const commands = new LarkCommands({
      store: () => {
        throw new Error('unused')
      },
      ensureOwnerChat: async () => {
        throw new Error('unused')
      },
      resetOwnerChat: async () => {
        throw new Error('unused')
      },
      updateBot,
      getBot: () => saved,
      getApp: () => app(),
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements the only LarkRestClient methods used here
      getClient: () => client as never
    })
    const event = (text: string, mentions: LarkInboundMessageEvent['mentions'] = []) => ({
      appId: APP,
      messageId: 'om_cmd',
      chatId: 'oc_group',
      chatType: 'group',
      msgType: 'text',
      content: JSON.stringify({ text }),
      senderOpenId: 'ou_owner',
      senderType: 'user',
      mentions
    })
    await commands.handle({
      app: app(),
      bot: saved,
      event: event('/grant all'),
      text: '/grant all',
      isGroup: true,
      externalId: larkConversationExternalId(APP, larkGroupContainerId('oc_group'))
    })
    expect(saved.members).toContainEqual(
      expect.objectContaining({
        id: LARK_ALL_MEMBERS,
        source: 'lark',
        workspaceId: APP,
        chatId: 'oc_group'
      })
    )
    expect(
      larkSenderRole(saved.members, APP, 'ou_anyone', { chatId: 'oc_group', privateChat: false })
    ).toBe('member')
    expect(
      larkSenderRole(saved.members, APP, 'ou_anyone', { chatId: 'oc_dm', privateChat: true })
    ).toBeNull()
    const mention = { key: '@_user_2', openId: 'ou_new', name: 'New' }
    await commands.handle({
      app: app(),
      bot: saved,
      event: event('/grant p2p @New', [mention]),
      text: '/grant p2p @New',
      isGroup: true,
      externalId: larkConversationExternalId(APP, larkGroupContainerId('oc_group'))
    })
    expect(
      larkSenderRole(saved.members, APP, 'ou_new', { chatId: 'oc_dm', privateChat: true })
    ).toBe('member')
    await commands.handle({
      app: app(),
      bot: saved,
      event: event('/revoke all'),
      text: '/revoke all',
      isGroup: true,
      externalId: larkConversationExternalId(APP, larkGroupContainerId('oc_group'))
    })
    expect(
      larkSenderRole(saved.members, APP, 'ou_anyone', { chatId: 'oc_group', privateChat: false })
    ).toBeNull()
    expect(
      larkSenderRole(saved.members, APP, 'ou_new', { chatId: 'oc_dm', privateChat: true })
    ).toBe('member')
    expect(updates.length).toBeGreaterThanOrEqual(3)
    expect(replies.length).toBeGreaterThanOrEqual(3)
  })

  it('marks Lark group askers eligible to leave their thread', () => {
    const link = {
      source: 'lark' as const,
      externalId: larkConversationExternalId(APP, larkGroupContainerId('oc_group')),
      bot: { kind: 'bot' as const, botId: 'bot-scout' }
    }
    const asker = {
      role: 'member',
      messageRef: `lark:${link.externalId}:om_1`
    }
    expect(askedInThread(asker, link)).toBe(true)
    expect(leaveEligibleBatch(link, asker)).toEqual({ leaveEligible: true })
    expect(
      askedInThread(
        { ...asker, messageRef: `lark:${larkConversationExternalId(APP, 'other')}:om_1` },
        link
      )
    ).toBe(false)
  })

  it('resolves post targets by owner DM, open id, and unique group name', () => {
    expect(larkPostChat([{ chatId: 'oc_a', name: 'Ops' }], 'ops')).toEqual({
      chatId: 'oc_a',
      name: 'Ops'
    })
    expect(larkPostChat([{ chatId: 'oc_a', name: 'Ops' }], 'oc_a')).toEqual({
      chatId: 'oc_a',
      name: 'Ops'
    })
    expect(larkPostChat([], 'missing')).toBe('not_in_group')
    expect(
      larkPostChat(
        [
          { chatId: 'oc_a', name: 'Ops' },
          { chatId: 'oc_b', name: 'ops' }
        ],
        'OPS'
      )
    ).toBe('ambiguous')
  })
})

it('requires a group @mention to wake the bot, even in a bound topic', async () => {
  const stateStore = new LarkStateStore(':memory:')
  const bot = makeTestBot({ id: 'bot-scout', name: 'Scout' })
  const routed: LarkRoutedMessage[] = []
  const router = new LarkRouter({
    stateStore,
    getApp: () => app(),
    getBot: () => bot,
    onAuthorizedMessage: async (message) => void routed.push(message),
    sendNotice: async () => undefined,
    now: () => 1
  })
  stateStore.upsertThread({
    appId: APP,
    threadId: 'omt_1',
    rootMessageId: 'om_root',
    chatId: 'oc_group',
    botId: bot.id,
    now: 1
  })
  const event = (
    messageId: string,
    text: string,
    mentions: LarkInboundMessageEvent['mentions']
  ) => ({
    appId: APP,
    messageId,
    chatId: 'oc_group',
    chatType: 'group',
    threadId: 'omt_1',
    rootId: 'om_root',
    msgType: 'text',
    content: JSON.stringify({ text }),
    senderOpenId: 'ou_owner',
    senderType: 'user',
    mentions
  })
  await router.handleMessage(event('om_plain', 'no mention here', []))
  expect(routed).toHaveLength(0)
  await router.handleMessage(
    event('om_mention', '@_user_1 hi', [{ key: '@_user_1', openId: 'ou_bot', name: 'Scout' }])
  )
  expect(routed).toHaveLength(1)
})

it('routes a group command reply without dispatching it to the agent', async () => {
  const stateStore = new LarkStateStore(':memory:')
  const bot = makeTestBot({ id: 'bot-scout', name: 'Scout' })
  const routed: LarkRoutedMessage[] = []
  const handled: string[] = []
  const router = new LarkRouter({
    stateStore,
    getApp: () => app(),
    getBot: () => bot,
    onAuthorizedMessage: async (message) => void routed.push(message),
    sendNotice: async () => undefined,
    settingsOfApp: () => ({ defaultModel: null, groupConversationMode: 'shared' }),
    handleCommand: async (input) => {
      handled.push(input.externalId ?? 'none')
      return true
    },
    now: () => 1
  })
  await router.handleMessage({
    appId: APP,
    messageId: 'om_cmd',
    chatId: 'oc_group',
    chatType: 'group',
    msgType: 'text',
    content: JSON.stringify({ text: '@_user_1 /help' }),
    senderOpenId: 'ou_owner',
    senderType: 'user',
    mentions: [{ key: '@_user_1', openId: 'ou_bot', name: 'Scout' }]
  })
  expect(routed).toHaveLength(0)
  expect(handled).toEqual([larkConversationExternalId(APP, larkGroupContainerId('oc_group'))])
})
