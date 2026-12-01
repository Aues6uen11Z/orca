import type { PluginLanguageServerContribution } from '../../shared/plugins/contributions/plugin-language-server-contribution'
import { resolveContainedPluginArtifact } from '../plugins/artifacts/plugin-contained-artifact'
import { resolveCommandOnLocalPath } from '../ipc/command-path/command-path-resolver'
import { resolveLoginShellEnvironment } from '../startup/shell-environment/login-shell-environment'
import { goLanguageNavigationEnvironment } from './go-language-navigation-environment'
import type { LanguageNavigationProvider } from './language-navigation-service'
import type { LanguageNavigationUnavailableReason } from '../../shared/language-navigation/language-navigation-contract'

export class LanguageNavigationUnavailableError extends Error {
  constructor(readonly reason: LanguageNavigationUnavailableReason) {
    super(reason)
  }
}

export async function resolveLanguageNavigationCommand(
  rootDir: string,
  server: PluginLanguageServerContribution
): Promise<Pick<LanguageNavigationProvider, 'command' | 'env'>> {
  if (server.commandSource !== 'host') {
    return { command: await resolveContainedPluginArtifact(rootDir, server.command) }
  }
  if (server.command !== 'gopls') {
    throw new Error('Unsupported host language server')
  }
  const env = goLanguageNavigationEnvironment(
    await resolveLoginShellEnvironment({ keepCaptured: true })
  )
  const [command, go] = await Promise.all([
    resolveCommandOnLocalPath('gopls', { env, cwd: '' }),
    resolveCommandOnLocalPath('go', { env, cwd: '' })
  ])
  if (!command || !go) {
    throw new LanguageNavigationUnavailableError(command ? 'go-missing' : 'gopls-missing')
  }
  return { command, env }
}

export function languageNavigationUnavailable(error: unknown) {
  return {
    kind: 'unavailable' as const,
    reason:
      error instanceof LanguageNavigationUnavailableError
        ? error.reason
        : ('server-unavailable' as const)
  }
}
