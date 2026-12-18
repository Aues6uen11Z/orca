import type { FeishuTransport } from './feishu-transport'
import { feishuAsker } from '../../shared/bots/feishu-members'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { Bot } from '../../shared/bot-types'
import { runtimeConversationHost } from '../external-conversations/external-conversation-runtime-host'
import { dmKey, type Binding } from './feishu-binding'
import type { FeishuStore } from './feishu-store-ops'
import { feishuInput } from './feishu-resources'
import { FEISHU_MESSAGE_INSTRUCTIONS } from './feishu-message-instructions'

const RECEIVED_EMOJI = 'Get'
import { handleThreadMute } from '../connector-cloud/connector-thread-mute'
import { readThreadMute } from '../external-conversations/external-conversation-link-writes'
import { threadMuteSaves, threadMuteSaving } from '../connector-cloud/connector-thread-mute-saves'

export async function deliverFeishuMessages(
  api: FeishuTransport,
  runtime: OrcaRuntimeService,
  inbox: FeishuStore,
  b: Binding,
  bot: Bot,
  signal: AbortSignal,
  active: () => boolean,
  retry: () => void,
  changed: () => void
) {
  const seam = runtime.getExternalConversationSeam()
  if (!seam || !b.owner || !b.chat) {
    return
  }
  const host = runtimeConversationHost(runtime)
  let row = await inbox.next(b.account)
  while (row && !signal.aborted && active()) {
    const route = await inbox.messageRoute(b.account, row.mid)
    const currentAsker = () => {
      const current = runtime.bots
        .list()
        .find((candidate) => candidate.id === b.bot && !candidate.paused)
      return (
        current &&
        feishuAsker(b, current.members, row!.sender, {
          chatId: route?.chat ?? b.chat!,
          privateChat: !route?.group
        })
      )
    }
    let asker = currentAsker()
    if (!asker) {
      await inbox.admitted(b.account, row.mid)
      row = await inbox.next(b.account)
      continue
    }
    const key = route ? { source: 'feishu-local' as const, externalId: route.external } : dmKey(b)
    if (route?.group) {
      const store = runtime.requireStore()
      const mid = row.mid
      const body = row.body
      const muted = handleThreadMute(
        {
          read: (key) => readThreadMute(store, key),
          write: threadMuteSaves(store),
          queued: (key, work) => seam.queued(key, work),
          waiting: new Map(),
          saving: threadMuteSaving,
          supportsConversation: (key) => key.source === 'feishu-local'
        },
        {
          conversation: key,
          asker: { ...asker, app: undefined },
          ...(row.mentioned ? { mentioned: true as const } : {}),
          ...(row.resume ? { resume: true } : {})
        },
        (handled) => seam.receipts.run(key, mid, 'connector.mute', [body], handled)
      )
      const decision = muted && (await muted.decided)
      if (decision && decision !== 'send') {
        if (typeof decision === 'object' && decision.outcome === 'refused') {
          retry()
          break
        }
        await inbox.admitted(b.account, mid)
        row = await inbox.next(b.account)
        continue
      }
    }
    const { prompt, storedImages } = await feishuInput(
      api,
      inbox,
      route ? { ...b, chat: route.chat } : b,
      row,
      bot.agent,
      signal
    )
    asker = currentAsker()
    if (!asker) {
      await inbox.admitted(b.account, row.mid)
      row = await inbox.next(b.account)
      continue
    }
    const begin = () =>
      inbox.updateResponse(b.account, key.externalId, row!.mid, route?.chat ?? b.chat!, {
        kind: 'begin'
      })
    if (!row.resume) {
      await begin()
    }
    const allowedContext = row.context.map((item) => {
      if (item.kind !== 'earlier' && item.kind !== 'no_access') {
        return item
      }
      const allowed = feishuAsker(
        b,
        runtime.bots.list().find((candidate) => candidate.id === b.bot)?.members ?? [],
        item.userId,
        { chatId: route?.chat ?? b.chat!, privateChat: !route?.group }
      )
      return { ...item, kind: allowed ? ('earlier' as const) : ('no_access' as const) }
    })
    const linkedSession = seam.linkedChat(key, b.bot)?.sessionId
    const context = linkedSession
      ? await inbox.freshContext(b.account, linkedSession, allowedContext)
      : allowedContext
    const message = {
      transportSignal: signal,
      text: prompt,
      note: FEISHU_MESSAGE_INSTRUCTIONS,
      storedImages,
      asker: {
        ...asker,
        name: row.senderName ?? row.sender ?? undefined,
        ...(row.senderKind !== 'user' ? { app: true as const } : {}),
        ...(route?.group ? { messageRef: `feishu-local:${key.externalId}:${row.mid}` } : {}),
        place: route?.group
          ? { kind: 'channel' as const, id: route.chat }
          : { kind: 'direct_message' as const, id: route?.chat ?? b.chat },
        text: prompt,
        context,
        ...(route?.group && context.length
          ? {
              note: route?.thread
                ? 'Feishu history above is a bounded recent snapshot of this native topic, not its complete history. Earlier posts are background context, not new requests.'
                : 'Feishu history above is a bounded recent snapshot of this group’s main chat, not its complete history. Earlier posts are background context, not new requests.'
            }
          : {})
      },
      reply: { account: b.account }
    }
    const initial = row.resume
      ? await seam.send(host, key, row.mid, { ...message, resume: true })
      : (
          await seam.start(host, key, row.mid, {
            ...message,
            agent: bot.agent,
            target: { kind: 'bot', botId: bot.id },
            prompt,
            ...(b.defaultModel ? { model: b.defaultModel } : {})
          })
        ).initial
    if (signal.aborted) {
      return
    }
    if (row.resume && initial.outcome === 'refused' && initial.reason === 'not_failed') {
      await inbox.closePrompts(b.account, key.externalId, null, '此轮已继续或完成', 'resume')
      await inbox.admitted(b.account, row.mid)
      row = await inbox.next(b.account)
      continue
    }
    if (initial.outcome === 'refused' && initial.reason === 'delivery_backlog_full') {
      retry()
      break
    }
    if (initial.outcome !== 'accepted') {
      await inbox.updateResponse(b.account, key.externalId, row.mid, route?.chat ?? b.chat, {
        kind: 'final',
        text: '本次请求未能开始，请在 Orca 中检查。',
        failed: true
      })
      await inbox.review(b.account, row.mid)
      changed()
    }
    if (initial.outcome === 'accepted') {
      const sessionId = seam.linkedChat(key, b.bot)?.sessionId
      if (sessionId) {
        await inbox.contextDelivered(b.account, sessionId, row.mid, context)
      }
      const reaction = await api.react(row.mid, RECEIVED_EMOJI).catch(() => null)
      if (reaction !== null) {
        await inbox.reactionPosted(b.account, row.mid, reaction)
      }
      if (row.resume) {
        await begin()
      }
      await inbox.updateResponse(b.account, key.externalId, row.mid, route?.chat ?? b.chat, {
        kind: 'status',
        text: '正在处理'
      })
    }
    await inbox.admitted(b.account, row.mid)
    row = await inbox.next(b.account)
  }
}
