import { useMemo } from 'react'
import { botErrorMessage } from '@/components/bots/bot-presentation'
import { newBotHomeChat } from '@/components/bots/bot-session-open'
import { useBotForWorkspace } from '@/components/bots/bot-workspace'
import type { NativeChatStructuredComposerTransport } from './native-chat-structured-composer-transport'

export function useNativeChatNewHomeChat(
  worktreeId: string | undefined
): NativeChatStructuredComposerTransport['newHomeChat'] {
  const bot = useBotForWorkspace(worktreeId ?? null)
  return useMemo(
    () =>
      bot
        ? {
            run: async () => {
              try {
                await newBotHomeChat(bot, worktreeId)
                return null
              } catch (error) {
                return botErrorMessage(error)
              }
            }
          }
        : undefined,
    [bot, worktreeId]
  )
}
