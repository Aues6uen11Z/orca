import {
  languageNavigationRemoteQuerySchema,
  languageNavigationRemoteReleaseSchema
} from '../../../../../shared/language-navigation/language-navigation-contract'
import {
  LANGUAGE_NAVIGATION_UNAVAILABLE,
  queryWorkspaceLanguageNavigation
} from '../../../../language-navigation/workspace-language-navigation'
import { resolveBundledLanguageNavigationProvider } from '../../../../language-navigation/bundled-language-navigation-provider'
import { LanguageNavigationService } from '../../../../language-navigation/language-navigation-service'
import {
  LanguageNavigationUnavailableError,
  languageNavigationUnavailable
} from '../../../../language-navigation/language-navigation-command'
import { defineMethod, type RpcContext } from '../../core'

const service = new LanguageNavigationService()

export const disposeRuntimeLanguageNavigation = (): Promise<void> => service.dispose()

function remoteClientId({ clientKind, pairedDeviceId, caller }: RpcContext, session: string) {
  if (
    clientKind === 'runtime' &&
    pairedDeviceId &&
    caller?.kind === 'paired-device' &&
    !caller.agent
  ) {
    return JSON.stringify([pairedDeviceId, session])
  }
  return null
}

export const LANGUAGE_NAVIGATION_METHODS = [
  defineMethod({
    name: 'languageNavigation.query',
    permission: 'workspace',
    share: 'not-shared',
    params: languageNavigationRemoteQuerySchema,
    handler: async ({ clientSession, providerVersion, ...input }, context) => {
      const clientId = remoteClientId(context, clientSession)
      if (!clientId || context.signal?.aborted) {
        return LANGUAGE_NAVIGATION_UNAVAILABLE
      }
      const startedAt = Date.now()
      const report = (result: Awaited<ReturnType<typeof queryWorkspaceLanguageNavigation>>) => {
        if (result.kind !== 'ok') {
          console.warn(
            '[language-navigation]',
            input.kind,
            input.relativePath,
            result.kind,
            'reason' in result ? result.reason : '',
            `${Date.now() - startedAt}ms`
          )
        }
        return result
      }
      try {
        const provider = await resolveBundledLanguageNavigationProvider(
          input.providerId,
          providerVersion
        )
        return provider
          ? report(
              await queryWorkspaceLanguageNavigation(
                service,
                context.runtime,
                clientId,
                input,
                provider,
                context.signal
              )
            )
          : report(LANGUAGE_NAVIGATION_UNAVAILABLE)
      } catch (error) {
        if (!(error instanceof LanguageNavigationUnavailableError)) {
          console.warn(
            '[language-navigation]',
            input.kind,
            input.relativePath,
            error instanceof Error ? error.message : String(error)
          )
        }
        return report(languageNavigationUnavailable(error))
      }
    }
  }),
  defineMethod({
    name: 'languageNavigation.release',
    permission: 'workspace',
    share: 'not-shared',
    params: languageNavigationRemoteReleaseSchema,
    handler: ({ workspaceId, clientSession, providerId }, context) => {
      const clientId = remoteClientId(context, clientSession)
      if (clientId) {
        void service.releaseWorkspace(clientId, workspaceId, providerId)
      }
      return null
    }
  })
]
