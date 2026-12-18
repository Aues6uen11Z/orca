import { useMemo } from 'react'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { getVerifiedNativeChatCommands } from '../../../../../../shared/native-chat/input/commands/native-chat-agent-profiles'
import type {
  NativeChatSessionSkill,
  SlashCommandSuggestion
} from '../../../../../../shared/native-chat/input/commands/native-chat-slash-commands'
import { nativeChatSessionSkills } from '../../../../../../shared/native-chat/input/commands/native-chat-skill-visibility'
import { structuredSessionSlashCommands } from '../../../../../../shared/agent-session/view/structured-agent-session-slash-menu'
import { withNativeChatResumeCommand } from '@/components/native-chat/composer/pickers/use-native-chat-resume-command'
import { withNativeChatSideChatRows } from '@/components/native-chat/composer/pickers/use-native-chat-side-chat-command'
import { withNativeChatBotNewCommand } from '../../../../../../shared/native-chat/input/commands/native-chat-bot-new-command'
import { useTranslate } from '@/i18n/use-translate'
import type { NativeChatStructuredComposerTransport } from '@/components/native-chat/composer/submit/native-chat-structured-composer-transport'

export type NativeChatComposerCatalog = {
  agentCommands: readonly SlashCommandSuggestion[]
  sessionSkills: readonly NativeChatSessionSkill[] | undefined
}

/** Structured chats use host and session-loaded commands/skills plus Orca /resume, /btw and /mcp; PTY chats retain curated catalogs. */
export function useNativeChatComposerCatalog(
  agent: AgentType,
  structuredTransport: NativeChatStructuredComposerTransport | undefined,
  menuAgent: AgentType,
  reported: NativeChatStructuredComposerTransport['sessionCommands']
): NativeChatComposerCatalog {
  const t = useTranslate()
  const structured = Boolean(structuredTransport)
  const conversationCommands = structuredTransport?.conversationCommands
  const compactInstructions = structuredTransport?.compactInstructions
  const interactionModeSupported =
    structuredTransport?.optionSnapshot.some((entry) => entry.id === 'interactionMode') === true
  const accountUsage = structuredTransport?.accountUsage !== undefined
  const threadGoalSupported = structuredTransport?.threadGoal !== undefined
  const mcpPanel = structuredTransport?.mcpPanel !== undefined
  const fork = structuredTransport?.fork !== undefined
  const newHomeChat = structuredTransport?.newHomeChat !== undefined
  const sideChat = structuredTransport?.sideChat !== undefined
  const btwAnswered = structuredTransport?.btw !== undefined
  const sideChatNotReady = structuredTransport?.sideChat?.notReadyReason ?? null
  const agentCommands = useMemo(() => {
    if (!structured) {
      return getVerifiedNativeChatCommands(agent)
    }
    const commands = withNativeChatResumeCommand(
      structuredSessionSlashCommands(agent, conversationCommands, reported, {
        compactInstructions,
        interactionModeSupported,
        mcpPanel,
        menuAgent,
        threadGoalSupported
      }),
      accountUsage,
      fork
    )
    const withNew = newHomeChat
      ? withNativeChatBotNewCommand(
          commands,
          t('components.native-chat.botNewCommand.description', 'Start a new Home Chat')
        )
      : commands
    return sideChat || btwAnswered
      ? withNativeChatSideChatRows(withNew, sideChatNotReady, btwAnswered)
      : withNew
  }, [
    accountUsage,
    agent,
    menuAgent,
    fork,
    newHomeChat,
    sideChat,
    sideChatNotReady,
    btwAnswered,
    compactInstructions,
    conversationCommands,
    reported,
    structured,
    interactionModeSupported,
    mcpPanel,
    threadGoalSupported,
    t
  ])
  const sessionSkills = useMemo(
    () => nativeChatSessionSkills(menuAgent, reported),
    [menuAgent, reported]
  )
  return { agentCommands, sessionSkills }
}
