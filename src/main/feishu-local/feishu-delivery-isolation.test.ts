import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { FeishuInbox } from './feishu-inbox'
import type { FeishuStore } from './feishu-store-ops'
import { FeishuCardDelivery } from './feishu-card-delivery'
import { drainFeishuTextOutbox } from './feishu-text-outbox'
import { drainFeishuOutbox } from './feishu-outbox'
import { dmKey } from './feishu-binding'
import { FeishuApiError, type FeishuTransport } from './feishu-transport'
import type { ConnectorReplyJournal } from '../connector-cloud/connector-reply-outbox'
import type { JournalConnectorReplyRow } from '../../shared/agent-session/journal/journal-connector-reply'

it('isolates recalled replies across pages and restart, and does not mark failed final answers sent', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'feishu-delivery-'))
  const path = join(dir, 'inbox.sqlite')
  let inbox = new FeishuInbox(path)
  const now = 1800000001000
  vi.spyOn(Date, 'now').mockReturnValue(now)
  const posted: string[] = []
  const attempts: string[] = []
  let transient = true
  const api: Pick<FeishuTransport, 'request' | 'reply' | 'upload' | 'uploadImage' | 'unreact'> = {
    request: async (method, path) => {
      if (path.includes('om_bad')) {
        throw new FeishuApiError(230011, method)
      }
      if (path.includes('om_retry') && transient) {
        throw new FeishuApiError(230020, method)
      }
      return { data: { card_id: '12345' } }
    },
    reply: async (original) => {
      const target = `/open-apis/im/v1/messages/${original}/reply`
      attempts.push(target)
      if (original.includes('om_bad')) {
        throw new FeishuApiError(230011, 'POST')
      }
      if (original.includes('om_retry') && transient) {
        throw new FeishuApiError(230020, 'POST')
      }
      posted.push(target)
      return `${original}_sent`
    },
    upload: async () => 'file_fixture',
    uploadImage: async () => 'img_fixture',
    unreact: async () => {}
  }
  const store: FeishuStore = {
    credential: async (...args) => inbox.credential(...args),
    finishReply: async (...args) => inbox.finishReply(...args),
    postWindowStart: async (...args) => inbox.postWindowStart(...args),
    replyState: async (...args) => inbox.replyState(...args),

    deliveryReady: async (...args) => inbox.deliveryReady(...args),
    deliveryFailed: async (...args) => inbox.deliveryFailed(...args),
    deliverySucceeded: async (...args) => inbox.deliverySucceeded(...args),
    deliveryRetrying: async (...args) => inbox.deliveryRetrying(...args),
    putRoute: async (...args) => inbox.putRoute(...args),
    messageRoute: async (...args) => inbox.messageRoute(...args),
    laneRoute: async (...args) => inbox.laneRoute(...args),
    putCard: async (...args) => inbox.putCard(...args),
    getCard: async (...args) => inbox.getCard(...args),
    replyMessage: async (...args) => inbox.replyMessage(...args),
    questionResponse: async (...args) => inbox.questionResponse(...args),
    questionContinuation: async (...args) => inbox.questionContinuation(...args),
    cardkit: async (...args) => inbox.cardkit(...args),
    cardSequence: async (...args) => inbox.cardSequence(...args),
    updateResponse: async (...args) => inbox.updateResponse(...args),
    activeOriginal: async (...args) => inbox.activeOriginal(...args),
    workerResponse: async (...args) => inbox.workerResponse(...args),
    pendingCards: async (...args) => inbox.pendingCards(...args),
    pendingChoice: async (...args) => inbox.pendingChoice(...args),
    claimCard: async (...args) => inbox.claimCard(...args),
    claimCardFor: async (...args) => inbox.claimCardFor(...args),
    closeCard: async (...args) => inbox.closeCard(...args),
    closePrompts: async (...args) => inbox.closePrompts(...args),
    sendingCard: async (...args) => inbox.sendingCard(...args),
    postedCard: async (...args) => inbox.postedCard(...args),
    bindings: async (...args) => inbox.bindings(...args),
    add: async (...args) => inbox.add(...args),
    remove: async (...args) => inbox.remove(...args),
    pair: async (...args) => inbox.pair(...args),
    setDefaultModel: async (...args) => inbox.setDefaultModel(...args),
    claimCommand: async (...args) => inbox.claimCommand(...args),
    accept: async (...args) => inbox.accept(...args),
    next: async (...args) => inbox.next(...args),
    freshContext: async (...args) => inbox.freshContext(...args),
    contextDelivered: async (...args) => inbox.contextDelivered(...args),
    sender: async (...args) => inbox.sender(...args),
    laneSender: async (...args) => inbox.laneSender(...args),
    stageFile: async (...args) => inbox.stageFile(...args),
    artifacts: async (...args) => inbox.artifacts(...args),
    uploaded: async (...args) => inbox.uploaded(...args),
    filePosted: async (...args) => inbox.filePosted(...args),
    takeProgress: async (...args) => inbox.takeProgress(...args),
    reactionPosted: async (...args) => inbox.reactionPosted(...args),
    takeReaction: async (...args) => inbox.takeReaction(...args),
    stored: async (...args) => inbox.stored(...args),
    admitted: async (...args) => inbox.admitted(...args),
    review: async (...args) => inbox.review(...args),
    needsReview: async (...args) => inbox.needsReview(...args),
    queueReply: async (...args) => inbox.queueReply(...args),
    pendingReplies: async (...args) => inbox.pendingReplies(...args),
    mayPostReply: async (...args) => inbox.mayPostReply(...args),
    replyPosted: async (...args) => inbox.replyPosted(...args),
    mayPost: async (...args) => inbox.mayPost(...args)
  }
  try {
    const initial = inbox.add('scope', 'bot', { appId: 'cli_app', sealedSecret: 'sealed' })
    const event = {
      type: 'im.message.receive_v1',
      chat_type: 'p2p',
      message_type: 'text',
      create_time: '1800000000000',
      event_id: 'pair',
      message_id: 'om_pair',
      chat_id: 'oc_chat',
      sender_id: 'ou_owner',
      content: 'Test'
    } as const
    inbox.pair('scope', initial, event)
    const [b] = inbox.bindings('scope')
    const conversation = dmKey(b)
    const mids = [
      ...Array.from({ length: 33 }, (_, i) => `om_bad${String(i).padStart(2, '0')}`),
      'om_retry',
      'om_zgood'
    ]
    for (const mid of mids) {
      inbox.accept(b, { ...event, create_time: '1800000000001', event_id: mid, message_id: mid })
      inbox.updateResponse(b.account, conversation.externalId, mid, 'oc_chat', { kind: 'begin' })
      inbox.queueReply(b.account, mid, mid, 'Progress')
    }
    const signal = new AbortController().signal
    let cards = new FeishuCardDelivery(
      store,
      b,
      async () => api,
      signal,
      () => true
    )
    const drainText = () =>
      drainFeishuTextOutbox(
        store,
        b,
        () => true,
        () => {},
        cards
      )
    await drainText()
    expect(posted).toEqual(['/open-apis/im/v1/messages/om_zgood/reply'])
    expect(attempts).toHaveLength(35)
    expect(inbox.deliveryRetrying(b.account)).toBe(true)
    expect(inbox.needsReview(b.account)).toBe(true)
    inbox.close()
    inbox = new FeishuInbox(path)
    cards = new FeishuCardDelivery(
      store,
      b,
      async () => api,
      signal,
      () => true
    )
    await drainText()
    expect(attempts).toHaveLength(35)
    expect(inbox.deliveryReady(b.account, 'card:response:om_bad00', now + 3600000)).toBe(false)
    transient = false
    vi.mocked(Date.now).mockReturnValue(now + 16000)
    await drainText()
    expect(posted).toContain('/open-apis/im/v1/messages/om_retry/reply')
    expect(inbox.deliveryRetrying(b.account)).toBe(false)

    const owed: JournalConnectorReplyRow[] = ['om_bad00', 'om_zgood'].map((mid) => ({
      account: b.account,
      deliveryId: mid,
      conversation,
      sessionId: 'session',
      epoch: 'epoch',
      messageId: mid,
      queued: false,
      fill: { answerDeliveryId: mid, outcome: 'answered', prose: 'Final', filledAt: 1 }
    }))
    const sent: string[] = []
    const journal: ConnectorReplyJournal = {
      read: async () => owed,
      readOwed: async (_account, after, limit) =>
        owed.filter((r) => after === null || r.deliveryId > after).slice(0, limit),
      fillOutcomes: async () => false,
      sent: async (keys) => {
        sent.push(...keys.map((key) => key.deliveryId))
      }
    }
    await drainFeishuOutbox(
      api,
      journal,
      store,
      b,
      signal,
      () => true,
      () => {},
      'Test',
      cards
    )
    expect(sent).toEqual(['om_zgood'])
    expect(attempts.filter((target) => target.includes('om_bad00'))).toHaveLength(1)
  } finally {
    vi.restoreAllMocks()
    inbox.close()
    await rm(dir, { recursive: true, force: true })
  }
})
