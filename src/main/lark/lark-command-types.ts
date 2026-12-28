import type { Bot } from '../../shared/bot-types'
import type { BotEdit } from '../bots/core/bot-controller-store'
import type { ExternalConversationLinkStore } from '../external-conversations/external-conversation-links'
import type { LarkAppCredential } from './lark-credential-store'
import type { LarkRestClient } from './lark-rest-client'
import type { LarkInboundMessageEvent } from './lark-ws-events'

export type LarkCommandBridge = {
  store: () => ExternalConversationLinkStore
  ensureOwnerChat: (botId: string) => Promise<string>
  resetOwnerChat: (botId: string) => Promise<string>
  updateBot: (botId: string, edit: BotEdit) => Promise<Bot>
}

export type LarkCommandDeps = LarkCommandBridge & {
  getBot: (botId: string) => Bot | null
  getApp: (appId: string) => LarkAppCredential | null
  getClient: (appId: string) => LarkRestClient | null
}

export type LarkCommandInput = {
  app: LarkAppCredential
  bot: Bot
  event: LarkInboundMessageEvent
  text: string
  isGroup: boolean
  externalId: string | null
}
