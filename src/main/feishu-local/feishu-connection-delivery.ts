import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { deliverFeishuMessages } from './feishu-deliveries'
import { drainFeishuOutbox } from './feishu-outbox'
import type { Binding } from './feishu-binding'
import type { FeishuStore } from './feishu-store-ops'
import type { FeishuTransport } from './feishu-transport'
import type { FeishuMessageIngress } from './feishu-message-ingress'
import type { FeishuInteractions } from './feishu-interactions'
import type { Bot } from '../../shared/bot-types'

type Delivery = {
  runtime: OrcaRuntimeService
  inbox: FeishuStore
  binding: Binding
  signal: AbortSignal
  bot: () => Bot | false | undefined
  retryWork: () => void
  changed: () => void
  ingress: FeishuMessageIngress
  interactions: FeishuInteractions
}

export async function drainFeishuConnection(c: Delivery, api: FeishuTransport): Promise<void> {
  const b = c.binding
  const seam = c.runtime.getExternalConversationSeam()
  const bot = c.bot()
  if (!b.owner || !b.chat || !seam || !bot) {
    return
  }
  await deliverFeishuMessages(
    api,
    c.runtime,
    c.inbox,
    b,
    bot,
    c.signal,
    () => Boolean(c.bot()),
    () => c.retryWork(),
    () => c.changed()
  )
  const displayName = await c.ingress.displayName()
  // Answer cards before draining their resulting user messages on the next pass.
  try {
    await c.interactions.drain(displayName)
  } finally {
    await sendOwed(c, api, displayName)
  }
}
async function sendOwed(c: Delivery, api: FeishuTransport, displayName: string): Promise<void> {
  if (!c.binding.chat || !c.bot()) {
    return
  }
  const journal = getStructuredAgentSessionHost()?.deps.store.connectorReplies()
  if (!journal) {
    await c.runtime.ensureStructuredAgentSessionHost()
    c.retryWork()
    return
  }
  await drainFeishuOutbox(
    api,
    journal,
    c.inbox,
    c.binding,
    c.signal,
    () => !c.signal.aborted && Boolean(c.bot()),
    () => c.changed(),
    displayName,
    c.interactions.cards,
    c.runtime
  )
}
