import type {
  AgentSessionAcceptedInputSources,
  AgentSessionOptionsResult
} from '../../../../shared/agent-session/options/protocol/agent-session-options-result'

const ACCEPTED_OPTION_IDS = [
  'model',
  'effort',
  'fastMode',
  'serviceTier',
  'interactionMode',
  'contextMode'
] as const

export function structuredAgentSessionAcceptedInputSources(
  current: AgentSessionOptionsResult['current'],
  saved: Readonly<Record<string, unknown>>,
  selectedFastMode: boolean | undefined
): AgentSessionAcceptedInputSources {
  const sources: AgentSessionAcceptedInputSources = {}
  for (const key of ACCEPTED_OPTION_IDS) {
    if (current[key] !== undefined && saved[key] !== undefined) {
      sources[key] = 'saved'
    }
  }
  if (saved.fastMode === undefined && selectedFastMode === false) {
    sources.fastMode = 'policy'
  }
  return sources
}

export function defaultedOptions(
  saved: Readonly<Record<string, string>>,
  current: { model?: string; defaulted?: readonly string[] },
  selected: { defaulted?: readonly string[] },
  displayDefault: string | undefined
): ('model' | 'effort')[] {
  const defaults = (key: 'model' | 'effort') =>
    key === 'model' && !current.model
      ? displayDefault !== undefined || selected.defaulted?.includes(key) === true
      : current.defaulted?.includes(key)
  return (['model', 'effort'] as const).filter((key) => saved[key] === undefined && defaults(key))
}
