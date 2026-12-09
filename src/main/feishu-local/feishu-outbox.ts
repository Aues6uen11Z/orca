import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { readThreadMute } from '../external-conversations/external-conversation-link-writes'
import type { ConnectorReplyJournal } from '../connector-cloud/connector-reply-outbox'
import { outcomeSentence } from '../connector-cloud/connector-reply-outcome-sentence'
import { takeFeishuStop } from './feishu-stopped-turns'
import { dmKey, type Binding } from './feishu-binding'
import {
  isFeishuImageName,
  replyFeishu,
  uploadFeishuFile,
  uploadFeishuImage
} from './feishu-replies'
import type { FeishuStore } from './feishu-store-ops'
import type { FeishuCardDelivery } from './feishu-card-delivery'
import type { FeishuTransport } from './feishu-transport'
import { drainFeishuTextOutbox } from './feishu-text-outbox'

/** The journal owns one answer; the response store follows its latest accepted continuation. */
export async function drainFeishuOutbox(
  api: Pick<FeishuTransport, 'reply' | 'upload' | 'uploadImage' | 'unreact'>,
  journal: ConnectorReplyJournal,
  inbox: FeishuStore,
  b: Binding,
  signal: AbortSignal,
  active: () => boolean,
  changed: () => void,
  botName: string,
  cards: FeishuCardDelivery,
  runtime?: OrcaRuntimeService
): Promise<void> {
  if (!b.chat) {
    return
  }
  const threadLeft = (externalId: string, turn: number | undefined) => {
    const thread =
      runtime && readThreadMute(runtime.requireStore(), { source: 'feishu-local', externalId })
    return (
      typeof thread === 'object' &&
      thread !== null &&
      thread.muted &&
      turn !== undefined &&
      thread.leaveLine === turn
    )
  }
  const defaultChat = b.chat
  cards.name = botName
  await drainFeishuTextOutbox(inbox, b, active, changed, cards)
  const handedOff = new Set<string>()
  let after: string | null = null
  do {
    const rows = await journal.readOwed(b.account, after, 32)
    for (const row of rows) {
      after = row.deliveryId
      if (!active()) {
        return
      }
      await cards.attempts.run(`final:${row.deliveryId}`, async () => {
        const route = await inbox.messageRoute(b.account, row.deliveryId)
        const chat = route?.chat ?? defaultChat
        const fill = row.fill
        if (
          !fill ||
          row.account !== b.account ||
          row.conversation.source !== 'feishu-local' ||
          (row.conversation.externalId !== dmKey(b).externalId &&
            !(await inbox.laneRoute(b.account, row.conversation.externalId)))
        ) {
          return
        }
        if (await inbox.pendingChoice(b.account, row.deliveryId)) {
          return
        }
        if (fill.turnItemId && !handedOff.has(fill.answerDeliveryId)) {
          const siblings = await journal.read(row.sessionId)
          for (const sibling of siblings) {
            if (
              sibling.account === b.account &&
              sibling.conversation.source === 'feishu-local' &&
              sibling.conversation.externalId === row.conversation.externalId &&
              sibling.fill?.answerDeliveryId === fill.answerDeliveryId &&
              sibling.fill.turnItemId === fill.turnItemId &&
              sibling.deliveryId !== fill.answerDeliveryId
            ) {
              await inbox.updateResponse(
                b.account,
                row.conversation.externalId,
                sibling.deliveryId,
                chat,
                {
                  kind: 'handoff',
                  from: fill.answerDeliveryId,
                  turnItemId: fill.turnItemId,
                  at: Date.now()
                }
              )
            }
          }
          handedOff.add(fill.answerDeliveryId)
        }
        if (fill.answerDeliveryId !== row.deliveryId) {
          await journal.sent([{ account: b.account, deliveryId: row.deliveryId }])
          return
        }
        if (fill.answerDeliveryId === row.deliveryId) {
          if (!active()) {
            return
          }
          const artifacts = await inbox.artifacts(b.account, row.deliveryId)
          if (!active()) {
            return
          }
          for (const artifact of artifacts) {
            if (!['answered', 'quiet'].includes(fill.outcome) || artifact.posted) {
              continue
            }
            const image = isFeishuImageName(artifact.name)
            const key =
              artifact.key ??
              (image
                ? await uploadFeishuImage(api, artifact.name, artifact.bytes)
                : await uploadFeishuFile(api, artifact.name, artifact.bytes))
            if (!active()) {
              return
            }
            if (!artifact.key) {
              await inbox.uploaded(b.account, row.deliveryId, artifact.name, key)
            }
            if (!active()) {
              return
            }
            await replyFeishu(
              api,
              b.account,
              await inbox.replyMessage(b.account, row.deliveryId),
              chat,
              image
                ? { type: 'image' as const, content: { image_key: key } }
                : { type: 'file' as const, content: { file_key: key } },
              artifact.part
            )
            await inbox.filePosted(b.account, row.deliveryId, artifact.name)
          }
          if (!active()) {
            return
          }
        }
        const text = [
          fill.answerDeliveryId === row.deliveryId && fill.outcome !== 'quiet'
            ? fill.prose || outcomeSentence(fill.outcome, 'Orca')
            : '',
          ...(threadLeft(row.conversation.externalId, fill.turnStartedAt)
            ? ['已停止跟进本话题；再次 @ 我即可继续。']
            : [])
        ]
          .filter(Boolean)
          .join('\n\n')
        const id = await inbox.updateResponse(
          b.account,
          row.conversation.externalId,
          row.deliveryId,
          chat,
          {
            kind: 'final',
            turnItemId: fill.turnItemId ?? undefined,
            text,
            failed: fill.outcome === 'failed',
            cancelled: fill.outcome === 'cancelled'
          }
        )
        // A turn /stop ended reads as cancelled, or as interrupted when the stop caught it early.
        // Only the turn's own answer row speaks for it; its other rows leave the note to that row.
        const stoppedByCommand =
          fill.answerDeliveryId === row.deliveryId &&
          (fill.outcome === 'cancelled' || fill.outcome === 'interrupted') &&
          takeFeishuStop(row.sessionId, fill.turnStartedAt)
        const held =
          stoppedByCommand && !fill.prose && text === outcomeSentence(fill.outcome, 'Orca')
        if (!held && (!id || !(await cards.publish(id)))) {
          changed()
          return
        }
        const reaction = await inbox.takeReaction(b.account, row.deliveryId)
        if (reaction) {
          await api.unreact(row.deliveryId, reaction).catch(() => {})
        }
        await journal.sent([{ account: b.account, deliveryId: row.deliveryId }])
      })
    }
    if (rows.length < 32) {
      break
    }
  } while (!signal.aborted)
}
