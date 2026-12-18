// `/new` in a bot chat: starts a fresh Home Chat for the bot, shared by desktop and phone.

import type { SlashCommandSuggestion } from './native-chat-slash-commands'

export const NATIVE_CHAT_BOT_NEW_COMMAND = 'new'

const NEW_DRAFT = /^\/new(?:\s+([\s\S]*))?$/i

/** Whether `draft` is Orca's `/new`; `hasText` when text follows it, which it refuses. */
export function parseNativeChatBotNewDraft(draft: string): { hasText: boolean } | null {
  const match = NEW_DRAFT.exec(draft.trim())
  return match ? { hasText: Boolean(match[1]?.trim()) } : null
}

/** Orca's `/new` row replaces an agent's own `/new` while a bot chat offers it. */
export function withNativeChatBotNewCommand(
  commands: readonly SlashCommandSuggestion[],
  description: string
): SlashCommandSuggestion[] {
  return [
    { name: NATIVE_CHAT_BOT_NEW_COMMAND, description, orcaOwned: true },
    ...commands.filter((command) => command.name !== NATIVE_CHAT_BOT_NEW_COMMAND)
  ]
}
