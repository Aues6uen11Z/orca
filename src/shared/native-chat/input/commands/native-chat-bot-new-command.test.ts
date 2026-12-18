import { expect, it } from 'vitest'
import { parseNativeChatBotNewDraft } from './native-chat-bot-new-command'

it('distinguishes a bot Home Chat reset from provider commands and message text', () => {
  expect(parseNativeChatBotNewDraft(' /NEW ')).toEqual({ hasText: false })
  expect(parseNativeChatBotNewDraft('/new\nkeep this text')).toEqual({ hasText: true })
  expect(parseNativeChatBotNewDraft('/new-task')).toBeNull()
  expect(parseNativeChatBotNewDraft('Please explain /new')).toBeNull()
})
