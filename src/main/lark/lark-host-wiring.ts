import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { LarkBridge } from './lark-bridge'
import { replyLarkNote, replyLarkText } from './lark-bridge-delivery'
import { LarkCommands } from './lark-commands'
import type { LarkAppCredential } from './lark-credential-store'
import type { LarkAppSettings } from './lark-app-settings'
import type { LarkHostServiceDeps } from './lark-host-service-types'
import {
  completeLarkOwnerPairing,
  resolveLarkActorName,
  resolveLarkInboundSenderName
} from './lark-identity-lookup'
import { invalidateLarkDirectory } from './lark-people-directory'
import { LarkRouter } from './lark-router'
import { recordLarkSendOutcome } from './lark-send-permission'
import type { LarkRestClient } from './lark-rest-client'
import type { LarkStateStore } from './lark-state-store'
import { LarkWsManager } from './lark-ws-manager'

export function createLarkHostWiring(input: {
  deps: LarkHostServiceDeps
  stateStore: LarkStateStore
  appsCache: Map<string, LarkAppCredential>
  clients: Map<string, LarkRestClient>
  settingsOfApp: (appId: string) => LarkAppSettings
  updateAppMetadata: (
    appId: string,
    patch: Partial<Omit<LarkAppCredential, 'appId' | 'appSecret' | 'installationId'>>,
    expected?: (existing: LarkAppCredential) => boolean
  ) => Promise<LarkAppCredential | null>
  askLarkCliPending: (appId: string) => void
  recheckApp: (app: LarkAppCredential) => void
}) {
  const { deps, stateStore, appsCache, clients, settingsOfApp } = input
  const localBotName = (appId: string): string | undefined => {
    const app = appsCache.get(appId)
    return app && (deps.getBots().find((b) => b.id === app.botId)?.name ?? app.botName)
  }
  const bridge = new LarkBridge({
    seam: deps.seam,
    settingsOfApp,
    host: deps.host,
    stateStore,
    getClient: (appId) => clients.get(appId) ?? null,
    listConnectedAppIds: () => [...clients.keys()],
    getBotNameForApp: (appId) => localBotName(appId) ?? 'Orca',
    resolveLocalBotName: localBotName,
    resolveActorName: (appId, openId) =>
      resolveLarkActorName(appId, openId, {
        app: appsCache.get(appId),
        bots: deps.getBots(),
        stateStore
      }),
    resolveSenderName: (routed) =>
      resolveLarkInboundSenderName({
        client: clients.get(routed.app.appId) ?? null,
        app: routed.app,
        bots: deps.getBots(),
        stateStore,
        event: routed.event,
        now: deps.now?.()
      }),
    getRouter: () => router,
    replyJournal:
      deps.replyJournal ??
      (() => getStructuredAgentSessionHost()?.deps.store.connectorReplies() ?? null),
    onSendOutcome: (appId, outcome) =>
      recordLarkSendOutcome(input.updateAppMetadata, appsCache.get(appId), outcome),
    now: deps.now,
    outboxRetryBaseMs: deps.outboxRetryBaseMs,
    topicHistoryTimeoutMs: deps.topicHistoryTimeoutMs
  })
  const commands = deps.runtime
    ? new LarkCommands({
        runtime: deps.runtime,
        getBot: (botId) => deps.getBots().find((b) => b.id === botId) ?? null,
        getApp: (appId) => appsCache.get(appId) ?? null,
        getClient: (appId) => clients.get(appId) ?? null
      })
    : null
  const router = new LarkRouter({
    runtime: deps.runtime,
    stateStore,
    getApp: (appId) => appsCache.get(appId) ?? null,
    getBot: (botId) => deps.getBots().find((b) => b.id === botId) ?? null,
    onAuthorizedMessage: (routed) => {
      input.recheckApp(routed.app)
      return bridge.dispatchInbound(routed)
    },
    sendNotice: (app, event, text) => replyLarkText(clients.get(app.appId), event.messageId, text),
    sendNote: (app, event, text) => replyLarkNote(clients.get(app.appId), event.messageId, text),
    settingsOfApp,
    ...(commands ? { handleCommand: (commandInput) => commands.handle(commandInput) } : {}),
    onOwnerPaired: async (app, ownerOpenId, chatId) => {
      await completeLarkOwnerPairing(
        {
          getRestClient: (appId) => clients.get(appId) ?? null,
          updateAppMetadata: input.updateAppMetadata
        },
        app,
        ownerOpenId,
        chatId,
        deps.onOwnerPaired
      )
      input.askLarkCliPending(app.appId)
    },
    onPromptAnswer: (prompt, optionId, actorOpenId) =>
      bridge.answerPrompt(prompt, optionId, actorOpenId),
    onStopRequested: (appId, externalId, openMessageId, turnId) =>
      bridge.cancelConversation(appId, externalId, openMessageId, turnId),
    now: deps.now
  })
  const wsManager = new LarkWsManager({
    stateStore,
    isEnabled: deps.isEnabled,
    now: deps.now,
    failedRestartDelayMs: deps.failedRestartDelayMs,
    handlers: {
      onStateChange: (appId, state) => {
        if (state === 'connected') {
          void bridge.drainReplies(appId)
        }
        deps.onStateChanged?.()
      },
      onMessage: (event) => router.handleMessage(event),
      onCardAction: (event) => router.handleCardAction(event),
      onBotChat: (event) => invalidateLarkDirectory(event.appId)
    }
  })
  return { bridge, router, wsManager }
}
