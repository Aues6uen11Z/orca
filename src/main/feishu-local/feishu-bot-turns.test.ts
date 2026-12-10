import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { FeishuInbox } from './feishu-inbox'
import { feishuMessageRoute } from './feishu-route-key'
import type { FeishuMessage } from './feishu-message'

it('deduplicates automated inputs and keeps the loop limit across restarts until a person intervenes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'feishu-loop-'))
  const path = join(dir, 'db.sqlite')
  let store = new FeishuInbox(path)
  try {
    const pairing: FeishuMessage = {
      chat_type: 'p2p',
      message_type: 'text',
      chat_id: 'oc_dm',
      sender_id: 'ou_owner',
      message_id: 'om_pair',
      event_id: 'pair',
      create_time: '1800000000000',
      content: 'Pair'
    }
    store.pair(
      'scope',
      store.add('scope', 'bot', { appId: 'cli_test', sealedSecret: 'sealed' }),
      pairing
    )
    const [b] = store.bindings('scope')
    const grants = [
      { id: 'all', name: 'Group', source: 'feishu-local', workspaceId: b.app, chatId: 'oc_group' }
    ]
    const bot = (i: number): FeishuMessage => ({
      ...pairing,
      chat_type: 'group',
      chat_id: 'oc_group',
      sender_id: 'ou_agent',
      sender_type: 'user',
      agent: true,
      message_id: `om_bot_${i}`,
      event_id: `bot_${i}`,
      create_time: '1800000000100'
    })
    const accept = (m: FeishuMessage) => {
      store.putRoute(b.account, m.message_id, feishuMessageRoute(b, m))
      store.accept(b, m, [], grants)
    }
    for (let i = 0; i < 8; i++) {
      const m = bot(i)
      accept(m)
      accept(m)
      expect(store.next(b.account)?.mid).toBe(m.message_id)
      store.admitted(b.account, m.message_id)
    }
    store.close()
    store = new FeishuInbox(path)
    accept(bot(8))
    expect(store.next(b.account)).toBeUndefined()
    const human = {
      ...bot(9),
      sender_id: 'ou_member',
      agent: undefined,
      message_id: 'om_human',
      event_id: 'human'
    }
    accept(human)
    store.admitted(b.account, human.message_id)
    accept(bot(10))
    expect(store.next(b.account)?.mid).toBe('om_bot_10')
  } finally {
    store.close()
    await rm(dir, { recursive: true, force: true })
  }
})
