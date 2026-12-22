import type { Bot } from '../../shared/bot-types'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { LarkAppCredential } from './lark-credential-store'
import type { LarkRestClient } from './lark-rest-client'
import type { LarkInboundMessageEvent } from './lark-ws-events'

export type LarkCommandDeps = {
  runtime: OrcaRuntimeService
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
