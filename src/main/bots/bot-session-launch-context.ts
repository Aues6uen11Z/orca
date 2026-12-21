import type { Bot } from '../../shared/bot-types'
import type { AgentSessionRecord } from '../../shared/agent-session/lifecycle/agent-session-record'
import type { StructuredAgentSessionRuntimeDeps } from '../runtime/agent-session/installation/structured-agent-session-runtime-contract'
import { LARK_CLI_PROFILE_ENV } from '../feishu-local/feishu-lark-cli'
import { botSessionInstructions } from './bot-session-instructions'
import { appendBotBoundProjectInstructions } from './bot-project-session-context'
import { resolveBotSessionEnv, type BotProjectRuntimeEnvStore } from './bot-project-runtime-env'

export function botSessionLaunchContext(deps: {
  botOfRecord: (record: AgentSessionRecord) => Bot | null
  /** The bot whose session just started, when a side effect tracks it; defaults to a plain lookup. */
  noteSession?: (record: AgentSessionRecord) => Bot | null
  store: () => BotProjectRuntimeEnvStore & Parameters<typeof appendBotBoundProjectInstructions>[2]
  turnContext: Parameters<typeof botSessionInstructions>[0]
  larkCliProfile?: (botId: string) => string | undefined
}): Required<
  Pick<StructuredAgentSessionRuntimeDeps, 'resolveSessionInstructions' | 'resolveSessionEnv'>
> {
  return {
    resolveSessionInstructions: async (record, launchDirectory, linkedSkills, eachStart) => {
      const bot = (deps.noteSession ?? deps.botOfRecord)(record)
      const base = await botSessionInstructions(
        deps.turnContext,
        bot ? [bot] : [],
        { ...record, instructionsEachStart: eachStart },
        launchDirectory,
        linkedSkills
      )
      const instructions = await appendBotBoundProjectInstructions(base, bot, deps.store())
      const profile = bot ? deps.larkCliProfile?.(bot.id) : undefined
      if (!profile) {
        return instructions
      }
      const lark = larkCliInstructions(profile)
      return instructions ? `${instructions}\n\n${lark}` : lark
    },
    resolveSessionEnv: async (record) => {
      const bot = deps.botOfRecord(record)
      const profile = bot ? deps.larkCliProfile?.(bot.id) : undefined
      const env = await resolveBotSessionEnv(bot, deps.store())
      return profile ? { ...env, [LARK_CLI_PROFILE_ENV]: profile } : env
    }
  }
}

function larkCliInstructions(profile: string): string {
  return `lark-cli on this host is bound to this bot's own Feishu app (profile ${profile}): run \`lark-cli …\` to act in Feishu as the bot, adding \`--as bot\` where a command asks for the identity. \`--as user\` acts as the owner once they authorized the profile.`
}
