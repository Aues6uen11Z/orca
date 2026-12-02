import type { PluginLanguageServerContribution } from '../../shared/plugins/contributions/plugin-language-server-contribution'
import { resolveContainedPluginArtifact } from '../plugins/artifacts/plugin-contained-artifact'
import { resolveCommandOnLocalPath } from '../ipc/command-path/command-path-resolver'
import { resolveLoginShellEnvironment } from '../startup/shell-environment/login-shell-environment'
import { goLanguageNavigationEnvironment } from './go-language-navigation-environment'
import { pythonLanguageNavigationEnvironment } from './python-language-navigation-environment'
import { pythonNavigationInterpreter } from './python-navigation-interpreter'
import type { LanguageNavigationProvider } from './language-navigation-service'
import type { LanguageNavigationUnavailableReason } from '../../shared/language-navigation/language-navigation-contract'

export class LanguageNavigationUnavailableError extends Error {
  constructor(readonly reason: LanguageNavigationUnavailableReason) {
    super(reason)
  }
}

type HostServer = {
  environment: (source: NodeJS.ProcessEnv) => Record<string, string>
  /** A companion executable the server needs beside it on PATH. */
  requires?: { command: string; missing: LanguageNavigationUnavailableReason }
  missing: LanguageNavigationUnavailableReason
  /** LSP configuration sections, computed per workspace. */
  settings?: (
    root: string,
    env: NodeJS.ProcessEnv
  ) => Promise<Record<string, Record<string, unknown>>>
}

const HOST_SERVERS: Record<string, HostServer> = {
  gopls: {
    environment: goLanguageNavigationEnvironment,
    requires: { command: 'go', missing: 'go-missing' },
    missing: 'gopls-missing'
  },
  'pyright-langserver': {
    environment: pythonLanguageNavigationEnvironment,
    missing: 'pyright-missing',
    settings: async (root, env): Promise<Record<string, Record<string, unknown>>> => {
      const pythonPath = await pythonNavigationInterpreter(root, env)
      return pythonPath ? { python: { pythonPath } } : {}
    }
  }
}

export async function resolveLanguageNavigationCommand(
  rootDir: string,
  server: PluginLanguageServerContribution
): Promise<Pick<LanguageNavigationProvider, 'command' | 'env' | 'settings'>> {
  if (server.commandSource !== 'host') {
    return { command: await resolveContainedPluginArtifact(rootDir, server.command) }
  }
  const host = HOST_SERVERS[server.command]
  if (!host) {
    throw new Error('Unsupported host language server')
  }
  const env = host.environment(await resolveLoginShellEnvironment({ keepCaptured: true }))
  const [command, companion] = await Promise.all([
    resolveCommandOnLocalPath(server.command, { env, cwd: '' }),
    host.requires
      ? resolveCommandOnLocalPath(host.requires.command, { env, cwd: '' })
      : Promise.resolve('present')
  ])
  if (!command || !companion) {
    throw new LanguageNavigationUnavailableError(command ? host.requires!.missing : host.missing)
  }
  return { command, env, settings: await host.settings?.(rootDir, env) }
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
