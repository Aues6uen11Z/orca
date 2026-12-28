// What LarkBridge needs from its host.
import type { ConnectorReplyJournal } from '../connector-cloud/connector-reply-outbox'
import type { ExternalConversationHost } from '../external-conversations/external-conversation-host'
import type { ExternalConversationSeam } from '../external-conversations/external-conversation-seam'
import type { LarkAppSettings } from './lark-app-settings'
import type { LarkRestClient } from './lark-rest-client'
import type { LarkRoutedMessage, LarkRouter } from './lark-router'
import type { LarkSendOutcome } from './lark-send-permission'
import type { LarkStateStore } from './lark-state-store'

export type LarkBridgeDeps = {
  seam: () => ExternalConversationSeam | null
  host: () => ExternalConversationHost
  stateStore: LarkStateStore
  getClient: (appId: string) => LarkRestClient | null
  listConnectedAppIds: () => string[]
  getBotNameForApp: (appId: string) => string
  resolveLocalBotName?: (appId: string) => string | undefined
  /** Null for somebody whose name isn't known. */
  resolveActorName?: (appId: string, openId: string) => string | null
  settingsOfApp?: (appId: string) => LarkAppSettings
  resolveSenderName?: (routed: LarkRoutedMessage) => Promise<string | undefined>
  getRouter: () => LarkRouter
  getInstallationId?: (appId: string) => string | undefined
  replyJournal?: () => ConnectorReplyJournal | null
  onSendOutcome?: (appId: string, outcome: LarkSendOutcome) => void
  now?: () => number
  patchThrottleMs?: number
  outboxRetryBaseMs?: number
  topicHistoryTimeoutMs?: number
}
