import type { AgentSessionOptionCatalog } from './agent-session-option-catalog-types'

/** Trae lists its models live from the app-server; the launch catalog only opts a worker into a model pick. */
export const TRAE_SESSION_OPTION_CATALOG: AgentSessionOptionCatalog = {
  supportsWorkerLaunchPreferences: true,
  models: [],
  // The pick reaches the thread through session options, never through CLI arguments.
  modelApply: { launchArgs: () => [], midSession: { kind: 'unsupported' } },
  unknownModelOptions: []
}
