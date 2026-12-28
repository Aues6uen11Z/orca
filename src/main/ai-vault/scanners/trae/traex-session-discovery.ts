import { basename, join } from 'node:path'
import type { AiVaultAgentSource } from '../../discovery/ai-vault-agent-source'
import { traexPrivateHome } from './traex-home'

export const TRAEX_AI_VAULT_SOURCE: AiVaultAgentSource = {
  rootDirs: (options, wslHomeDirs) => [
    options.traeSessionsDir ?? join(traexPrivateHome(process.env), 'sessions'),
    ...wslHomeDirs.map((homeDir) => join(homeDir, '.trae', 'cli', 'sessions'))
  ],
  extensions: ['.jsonl'],
  filePredicate: (filePath) => basename(filePath).startsWith('rollout-')
}
