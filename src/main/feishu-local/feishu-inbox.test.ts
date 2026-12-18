import Database from '../sqlite/sync-database'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it, expect } from 'vitest'
import { readFeishuMessage } from './feishu-message'
import { dmKey } from './feishu-binding'
import { FeishuInbox } from './feishu-inbox'
import { cloudConversation } from '../../shared/connectors/connector-cloud-contract'

const app = { appId: 'cli_example', sealedSecret: 'sealed' }
const event = {
  type: 'im.message.receive_v1',
  chat_type: 'p2p',
  message_type: 'text',
  create_time: '1800000000000',
  event_id: 'event-one',
  message_id: 'om_first',
  chat_id: 'oc_one',
  sender_id: 'ou_one',
  content: 'Hello'
} as const

it('reads only this app’s authenticated messages and maps the thread and mention fields', () => {
  const envelope = {
    app_id: 'cli_example',
    event_id: 'event-one',
    sender: { sender_type: 'user', sender_id: { open_id: 'ou_one' } },
    message: {
      message_id: 'om_first',
      chat_id: 'oc_one',
      chat_type: 'group',
      message_type: 'text',
      create_time: '1800000000000',
      content: '{"text":"Hello @bot"}',
      root_id: 'om_root',
      parent_id: 'om_parent',
      thread_id: 'omt_thread',
      mentions: [{ key: '@_user_1', id: { open_id: 'ou_bot' }, name: 'Bot' }]
    }
  }
  expect(readFeishuMessage(envelope, 'cli_example')).toEqual({
    message_id: 'om_first',
    chat_id: 'oc_one',
    chat_type: 'group',
    message_type: 'text',
    create_time: '1800000000000',
    content: 'Hello @bot',
    root_id: 'om_root',
    thread_id: 'omt_thread',
    event_id: 'event-one',
    sender_id: 'ou_one',
    sender_type: 'user',
    reply_to: 'om_parent',
    mentions: [{ id: 'ou_bot', key: '@_user_1', name: 'Bot' }]
  })
  expect(readFeishuMessage(envelope, 'cli_other')).toBeNull()
  expect(
    readFeishuMessage(
      { ...envelope, sender: { sender_type: 'bot', sender_id: { open_id: 'ou_one' } } },
      'cli_example'
    )
  ).toMatchObject({ sender_id: 'ou_one', sender_type: 'bot' })
  expect(
    readFeishuMessage(
      { ...envelope, message: { ...envelope.message, message_id: '../../other' } },
      'cli_example'
    )
  ).toBeNull()
})

it('keeps the pairing, actor, original DM and both replay keys bound across a restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'feishu-inbox-'))
  const path = join(dir, 'inbox.sqlite')
  let inbox = new FeishuInbox(path)
  const other = new FeishuInbox(path)
  try {
    const b = inbox.add('first', 'bot', app)
    expect(other.bindings('second')).toEqual([])
    expect(() => other.add('second', 'another', app)).toThrow()
    expect(inbox.pair('first', b, event)).toBe(true)
    inbox.close()
    inbox = new FeishuInbox(path)
    const [bound] = inbox.bindings('first')
    expect(cloudConversation(dmKey(bound))).toBeNull()
    const next = { ...event, create_time: '1800000000100', message_id: 'om_next', event_id: 'next' }
    for (const denied of [
      event,
      { ...next, sender_id: 'ou_other' },
      { ...next, chat_id: 'oc_other' },
      { ...next, create_time: '1799999999999' }
    ]) {
      inbox.accept(bound, denied)
    }
    expect(inbox.next(b.account)).toBeUndefined()
    inbox.accept(bound, next, [
      { kind: 'no_access', userId: 'ou_other', text: 'Historical context only' }
    ])
    inbox.close()
    inbox = new FeishuInbox(path)
    expect(inbox.next(b.account)).toMatchObject({
      body: 'Hello',
      context: [{ kind: 'no_access', userId: 'ou_other', text: 'Historical context only' }]
    })
    inbox.admitted(b.account, next.message_id)
    inbox.accept(bound, { ...next, message_id: 'om_another' })
    inbox.accept(bound, { ...next, event_id: 'other' })
    expect(inbox.next(b.account)).toBeUndefined()
    expect(inbox.postWindowStart(b.account, 'om_next', 1000)).toBe(1000)
    expect(inbox.postWindowStart(b.account, 'om_next', 1000 + 55 * 60_000)).toBe(1000)
    expect(inbox.postWindowStart(b.account, 'om_unknown', 1000)).toBeNull()
    other.remove('second', 'bot', b.account)
    expect(inbox.bindings('first')).toHaveLength(1)
    inbox.remove('first', 'bot', b.account)
    const replacement = inbox.add('first', 'bot', app)
    inbox.remove('first', 'bot', b.account)
    expect(inbox.bindings('first')).toEqual([replacement])
  } finally {
    inbox.close()
    other.close()
    await rm(dir, { recursive: true, force: true })
  }
})

it('persists explicit replies and stops uncertain retries before the provider forgets their keys', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'feishu-replies-'))
  const path = join(dir, 'inbox.sqlite')
  let inbox = new FeishuInbox(path)
  try {
    const b = inbox.add('first', 'bot', app)
    inbox.pair('first', b, event)
    const [bound] = inbox.bindings('first')
    inbox.accept(bound, {
      ...event,
      create_time: '1800000000100',
      message_id: 'om_next',
      event_id: 'next'
    })
    inbox.admitted(b.account, 'om_next')
    expect(() => inbox.queueReply(b.account, 'om_foreign', 'foreign', 'No')).toThrow(/FOREIGN KEY/)
    expect(inbox.queueReply(b.account, 'om_next', 'progress', 'Working')).toEqual({
      status: 'queued'
    })
    expect(inbox.mayPostReply(b.account, 'progress', 1000)).toBe(true)
    inbox.close()
    inbox = new FeishuInbox(path)
    expect(inbox.queueReply(b.account, 'om_next', 'progress', 'Working')).toEqual({
      status: 'queued'
    })
    expect(inbox.pendingReplies(b.account)).toEqual([
      { id: 'progress', mid: 'om_next', text: 'Working' }
    ])
    expect(() => inbox.queueReply(b.account, 'om_next', 'progress', 'Changed')).toThrow(
      /reply id was reused/
    )
    expect(inbox.mayPostReply(b.account, 'progress', 2000)).toBe(true)
    expect(inbox.mayPostReply(b.account, 'progress', 3_301_000)).toBe(false)
    expect(inbox.pendingReplies(b.account)).toEqual([])
    expect(inbox.needsReview(b.account)).toBe(true)
    expect(() => inbox.queueReply(b.account, 'om_next', 'progress', 'Working')).toThrow(
      /needs review/
    )
    expect(inbox.queueReply(b.account, 'om_next', 'answer', 'Done')).toEqual({ status: 'queued' })
    expect(inbox.mayPostReply(b.account, 'answer', 3_302_000)).toBe(true)
    inbox.replyPosted(b.account, 'answer', 'om_posted')
    inbox.close()
    inbox = new FeishuInbox(path)
    expect(inbox.queueReply(b.account, 'om_next', 'answer', 'Done')).toEqual({
      status: 'posted',
      messageId: 'om_posted'
    })
    expect(inbox.mayPostReply(b.account, 'answer', 3_303_000)).toBe(false)
    expect(inbox.pendingReplies(b.account)).toEqual([])
    inbox.remove('first', 'bot', b.account)
    expect(inbox.needsReview(b.account)).toBe(false)
    expect(() => inbox.queueReply(b.account, 'om_next', 'answer', 'Done')).toThrow(/FOREIGN KEY/)
  } finally {
    inbox.close()
    await rm(dir, { recursive: true, force: true })
  }
})

it('opens a legacy profile grant without a secret and reserves each app once', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'feishu-upgrade-'))
  const file = join(dir, 'inbox.sqlite')
  try {
    const old = new Database(file)
    old.exec(`CREATE TABLE bindings(account TEXT PRIMARY KEY, scope TEXT NOT NULL, bot TEXT NOT NULL, profile TEXT NOT NULL, app TEXT NOT NULL UNIQUE, owner TEXT, chat TEXT, pairedAt INTEGER, UNIQUE(scope,bot));
      INSERT INTO bindings VALUES('old-account','scope','old-bot','old-profile','cli_old','ou_one','oc_one',42)`)
    old.close()
    const store = new FeishuInbox(file)
    try {
      const oldGrant = {
        account: 'old-account',
        bot: 'old-bot',
        app: 'cli_old',
        owner: 'ou_one',
        chat: 'oc_one',
        pairedAt: 42,
        defaultModel: null
      }
      expect(store.bindings('scope')).toEqual([oldGrant])
      expect(store.credential(oldGrant.account)).toBeNull()
      expect(() =>
        store.add('scope', 'other', { appId: 'cli_old', sealedSecret: 'encrypted' })
      ).toThrow()
      expect(() =>
        store.add('scope', 'old-bot', { appId: 'cli_new', sealedSecret: 'encrypted' })
      ).toThrow()
      const sdk = store.add('scope', 'new-bot', { appId: 'cli_new', sealedSecret: 'encrypted' })
      expect(store.credential(sdk.account)).toBe('encrypted')
      expect(() =>
        store.add('another', 'another', { appId: 'cli_new', sealedSecret: 'x' })
      ).toThrow()
      expect(new Set(store.bindings('scope'))).toEqual(new Set([oldGrant, sdk]))
      expect(store.setDefaultModel('scope', 'old-bot', 'model-x')).toBe(true)
      expect(store.bindings('scope').find((b) => b.bot === 'old-bot')?.defaultModel).toBe('model-x')
    } finally {
      store.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('claims commands durably without creating agent work or replaying an older grant', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'feishu-command-replay-'))
  const path = join(dir, 'inbox.sqlite')
  let inbox = new FeishuInbox(path)
  try {
    const b = inbox.add('scope', 'bot', app)
    expect(inbox.claimCommand(b.account, 'om_grant', 'grant-event')).toBe(true)
    expect(inbox.claimCommand(b.account, 'om_grant', 'grant-event')).toBe(false)
    expect(inbox.next(b.account)).toBeUndefined()
    inbox.close()
    inbox = new FeishuInbox(path)
    expect(inbox.claimCommand(b.account, 'om_grant', 'replay-event')).toBe(false)
    expect(inbox.claimCommand(b.account, 'om_duplicate', 'grant-event')).toBe(false)
    expect(inbox.claimCommand(b.account, 'om_revoke', 'revoke-event')).toBe(true)
    expect(inbox.next(b.account)).toBeUndefined()
  } finally {
    inbox.close()
    await rm(dir, { recursive: true, force: true })
  }
})

it('keeps a Feishu default model scoped to its binding after restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'feishu-default-model-'))
  const path = join(dir, 'inbox.sqlite')
  let inbox = new FeishuInbox(path)
  try {
    inbox.add('primary', 'bot', app)
    inbox.add('other', 'bot', { ...app, appId: 'cli_other' })
    inbox.setDefaultModel('primary', 'bot', 'channel-model')
    inbox.close()
    inbox = new FeishuInbox(path)

    expect(inbox.bindings('primary')[0]?.defaultModel).toBe('channel-model')
    expect(inbox.bindings('other')[0]?.defaultModel).toBeNull()
    inbox.setDefaultModel('primary', 'bot', null)
    expect(inbox.bindings('primary')[0]?.defaultModel).toBeNull()
  } finally {
    inbox.close()
    await rm(dir, { recursive: true, force: true })
  }
})
