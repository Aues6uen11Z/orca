import type { FeishuLocalState } from '../../shared/bots/feishu-local'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { Binding } from './feishu-binding'
import type { FeishuStore } from './feishu-store-ops'

/** Saves the default model for new Feishu conversations on the bot's binding. */
export async function applyFeishuDefaultModel(
  runtime: OrcaRuntimeService,
  inbox: FeishuStore,
  active: ReadonlyMap<string, { binding: Binding }>,
  scope: string,
  bot: string,
  model: string | null,
  state: () => Promise<FeishuLocalState>
): Promise<FeishuLocalState> {
  if (!(await inbox.setDefaultModel(scope, bot, model))) {
    throw new Error('Feishu is not connected')
  }
  const connection = active.get(bot)
  if (connection) {
    connection.binding.defaultModel = model
  }
  runtime.notifyBotsChanged({ botIds: [bot], kinds: ['settings'] })
  return state()
}
