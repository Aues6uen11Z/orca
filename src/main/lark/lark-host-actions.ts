import type { Bot } from '#shared/bot-types'
import { deliverLarkMessage, resolveLarkDeliveryTarget } from './lark-bridge-delivery'
import type { LarkAppCredential } from './lark-credential-store'
import { parseLarkConversationExternalId, parseLarkGroupContainerId } from './lark-message-text'
import { LarkPostRefused, larkPostPlaces, postLarkMessage } from './lark-post'
import type { LarkRestClient } from './lark-rest-client'
import type { LarkStateStore } from './lark-state-store'

export function larkBotApp(
  bots: readonly Bot[],
  apps: ReadonlyMap<string, LarkAppCredential>,
  clients: ReadonlyMap<string, LarkRestClient>,
  botId: string
): LarkAppCredential | null {
  const bot = bots.find((entry) => entry.id === botId)
  for (const entry of bot?.larkApps ?? []) {
    const app = apps.get(entry.appId)
    if (app && clients.has(entry.appId)) {
      return app
    }
  }
  return null
}

export function larkHostIsGroupConversation(
  stateStore: LarkStateStore,
  bots: readonly Bot[],
  botId: string,
  externalId: string
): boolean {
  const parsed = parseLarkConversationExternalId(externalId)
  if (!parsed) {
    return false
  }
  const bot = bots.find((entry) => entry.id === botId)
  if (!bot?.larkApps?.some((app) => app.appId === parsed.appId)) {
    return false
  }
  if (parseLarkGroupContainerId(parsed.containerId)) {
    return true
  }
  const thread = stateStore.findThread(parsed.appId, { threadId: parsed.containerId })
  return Boolean(thread && !thread.direct)
}

export async function larkHostPostAs(
  bots: readonly Bot[],
  apps: ReadonlyMap<string, LarkAppCredential>,
  clients: ReadonlyMap<string, LarkRestClient>,
  botId: string,
  target: string,
  text: string,
  postId: string
): Promise<{ place: string; label: string; messageId: string }> {
  const app = larkBotApp(bots, apps, clients, botId)
  const client = app ? clients.get(app.appId) : null
  if (!app || !client) {
    throw new LarkPostRefused('not_connected')
  }
  return postLarkMessage(client, app.appId, app.ownerOpenId, target, text, postId)
}

export async function larkHostPlacesAs(
  bots: readonly Bot[],
  apps: ReadonlyMap<string, LarkAppCredential>,
  clients: ReadonlyMap<string, LarkRestClient>,
  botId: string
): Promise<Awaited<ReturnType<typeof larkPostPlaces>>> {
  const app = larkBotApp(bots, apps, clients, botId)
  const client = app ? clients.get(app.appId) : null
  if (!app || !client) {
    throw new LarkPostRefused('not_connected')
  }
  return larkPostPlaces(client, app.appId)
}

export async function larkHostSendConversationText(input: {
  stateStore: LarkStateStore
  bots: readonly Bot[]
  apps: ReadonlyMap<string, LarkAppCredential>
  clients: ReadonlyMap<string, LarkRestClient>
  botId: string
  externalId: string
  text: string
}): Promise<boolean> {
  const parsed = parseLarkConversationExternalId(input.externalId)
  if (!parsed) {
    return false
  }
  const bot = input.bots.find((entry) => entry.id === input.botId)
  if (!bot?.larkApps?.some((app) => app.appId === parsed.appId)) {
    return false
  }
  const client = input.clients.get(parsed.appId)
  if (!client) {
    return false
  }
  const target = resolveLarkDeliveryTarget(
    input.stateStore,
    (appId) => input.apps.get(appId)?.botName ?? bot.name,
    parsed.appId,
    input.externalId
  )
  if (!target) {
    return false
  }
  await deliverLarkMessage(client, target, 'text', { text: input.text })
  return true
}
