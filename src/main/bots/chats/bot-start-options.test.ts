import { describe, expect, it } from 'vitest'
import type { AgentChatPermissionMode } from '../../../shared/agent-launch/permissions/agent-chat-permission-values'
import {
  botEffectivePermissionMode,
  botStartOptions,
  findReusableEmptyBotChat
} from './bot-start-options'

it('uses a channel model on a new chat without carrying options from another model', () => {
  const bot = {
    agent: 'trae' as const,
    launch: { model: 'bot-model', options: { effort: 'high', contextMode: 'max' } }
  }
  const settings = () => ({})
  expect(botStartOptions(settings, bot, true, 'channel-model')).toEqual({ model: 'channel-model' })
  expect(botStartOptions(settings, bot, true, 'bot-model')).toEqual({
    model: 'bot-model',
    effort: 'high',
    contextMode: 'max'
  })
})

describe('findReusableEmptyBotChat permissionMode matching', () => {
  it('never reuses a broader-access empty chat, only the expected mode or Ask after the Auto fallback', () => {
    const store = {
      getRecord: (id: string) =>
        id === 'empty-ask'
          ? { provider: 'claude', permissionMode: 'ask' }
          : { provider: 'claude', permissionMode: 'full-access' }
    }
    const tabbed = new Set(['empty-ask', 'empty-full'])
    const reuse = (
      chatIds: readonly string[],
      permissionMode: AgentChatPermissionMode | undefined,
      agentPermissionDefault: AgentChatPermissionMode = 'ask',
      fellBackToAsk = false
    ) =>
      findReusableEmptyBotChat(
        chatIds.map((chatId) => ({ chatId, empty: true })),
        tabbed,
        store,
        { agent: 'claude', permissionMode },
        () => true,
        {
          launchOptions: () => ({}),
          permissionMode: (bot) => botEffectivePermissionMode({ agentPermissionDefault }, bot),
          fellBackToAsk: () => fellBackToAsk
        }
      )

    // The broader chat comes first, so only the mode check keeps an Ask/Auto bot off it.
    const fullFirst = ['empty-full', 'empty-ask']
    expect(reuse(fullFirst, 'full-access')).toBe('empty-full')
    expect(reuse(fullFirst, 'auto', 'ask', true)).toBe('empty-ask')
    expect(reuse(fullFirst, 'auto')).toBeNull()
    expect(reuse(['empty-ask'], undefined, 'auto')).toBeNull()
    expect(reuse(fullFirst, 'ask')).toBe('empty-ask')
    expect(reuse(fullFirst, undefined)).toBe('empty-ask')
    expect(reuse(['empty-full'], 'auto')).toBeNull()
    expect(reuse(['empty-full'], 'ask')).toBeNull()
    expect(reuse(['empty-ask'], undefined, 'full-access')).toBeNull()
  })
})
