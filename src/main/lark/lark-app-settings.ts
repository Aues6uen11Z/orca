import type { Bot } from '../../shared/bot-types'
import type { LarkGroupConversationMode } from '../../shared/connector-bot-lark-contract'

export type LarkAppSettings = {
  defaultModel: string | null
  groupConversationMode: LarkGroupConversationMode
}

export const DEFAULT_LARK_APP_SETTINGS: LarkAppSettings = {
  defaultModel: null,
  groupConversationMode: 'topic'
}

export function larkAppSettings(bots: readonly Bot[], appId: string): LarkAppSettings {
  for (const bot of bots) {
    const app = bot.larkApps?.find((entry) => entry.appId === appId)
    if (app) {
      return {
        defaultModel: app.defaultModel ?? null,
        groupConversationMode: app.groupConversationMode ?? 'topic'
      }
    }
  }
  return DEFAULT_LARK_APP_SETTINGS
}
