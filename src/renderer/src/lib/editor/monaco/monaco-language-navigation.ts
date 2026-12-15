import type * as Monaco from 'monaco-editor'
import { useAppStore } from '@/store/index'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import {
  resolveEditorModelOwner,
  resolvedEditorModelOwnerKey
} from '@/components/editor/model-lifetime/identity/editor-model-owner'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type {
  LanguageNavigationDocument,
  LanguageNavigationPosition,
  LanguageNavigationProviderMetadata,
  LanguageNavigationQuery,
  LanguageNavigationRelease,
  LanguageNavigationResult
} from '../../../../../shared/language-navigation/language-navigation-contract'
import { fallbackMonacoNavigation } from './monaco-language-navigation-fallback'
import { installMonacoLanguageNavigationLocations } from './monaco-language-navigation-locations'
import { createLanguageNavigationNotices } from './monaco-language-navigation-notices'
import {
  installMonacoLanguageNavigationHistory,
  MonacoLanguageNavigationHistory
} from './monaco-language-navigation-history'
import {
  captureMonacoLanguageNavigationDocuments,
  getMonacoLanguageNavigationScope,
  type MonacoLanguageNavigationScope
} from './monaco-language-navigation-scope'

function normalizeProviders(
  providers: LanguageNavigationProviderMetadata[]
): LanguageNavigationProviderMetadata[] {
  return providers.map(({ id, revision, documents }) => {
    const entries = Object.entries(documents)
      .map(([extension, language]) => [extension.toLowerCase(), language] as const)
      .filter(([extension]) => /^\.[a-z0-9.]+$/u.test(extension))
      .sort(([a], [b]) => b.length - a.length || a.localeCompare(b))
    return {
      id,
      revision,
      documents: Object.fromEntries(entries),
      extensions: entries.map(([extension]) => extension)
    }
  })
}

function navigationLanguage(
  provider: LanguageNavigationProviderMetadata,
  path: string
): string | undefined {
  const lowerPath = path.toLowerCase()
  const extension = provider.extensions.find((candidate) => lowerPath.endsWith(candidate))
  return extension && provider.documents[extension]
}

export function installMonacoLanguageNavigation(monaco: typeof Monaco): () => void {
  const plugins = window.api?.plugins
  if (
    !plugins?.languageServersList ||
    !plugins.languageNavigationQuery ||
    !plugins.languageNavigationCancel
  ) {
    return () => {}
  }
  const { languageServersList, languageNavigationQuery, languageNavigationCancel } = plugins
  const history = new MonacoLanguageNavigationHistory()
  const locations = installMonacoLanguageNavigationLocations(monaco, history)
  const disposeHistory = installMonacoLanguageNavigationHistory(monaco, history)
  const reportAvailability = createLanguageNavigationNotices()
  const selectors: Monaco.IDisposable[] = []
  let providers: LanguageNavigationProviderMetadata[] = []
  const openScopes = new Map<string, { ownerKey: string; workspace: LanguageNavigationRelease }>()
  const releaseScope = (key: string, workspace: LanguageNavigationRelease): void => {
    openScopes.delete(key)
    void plugins.languageNavigationRelease?.(workspace).catch(() => undefined)
  }
  const stopWatchingFiles = subscribeAppStoreKeys(['openFiles'], () => {
    const state = useAppStore.getState()
    for (const [key, { ownerKey, workspace }] of openScopes) {
      const hasOpenSource = state.openFiles.some(
        (file) =>
          file.mode === 'edit' &&
          file.worktreeId === workspace.workspaceId &&
          !file.pendingOwnerMigration &&
          providers.some((provider) => navigationLanguage(provider, file.filePath)) &&
          resolvedEditorModelOwnerKey(resolveEditorModelOwner(file, state)) === ownerKey
      )
      if (!hasOpenSource) {
        releaseScope(key, workspace)
      }
    }
  })
  let refreshSequence = 0
  let registeredExtensions: string[] = []
  let disposed = false
  type Answer = {
    result: LanguageNavigationResult
    scope: MonacoLanguageNavigationScope
    documents: Map<string, LanguageNavigationDocument>
  }

  async function request(
    kind: LanguageNavigationQuery['kind'],
    model: Monaco.editor.ITextModel,
    position: Monaco.Position,
    token: Monaco.CancellationToken,
    context?: Monaco.languages.ReferenceContext
  ): Promise<Answer | undefined> {
    if (token.isCancellationRequested || model.isDisposed()) {
      return
    }
    const provider = providers.find((candidate) => navigationLanguage(candidate, model.uri.path))
    const scope = provider && getMonacoLanguageNavigationScope(model)
    const languageId = provider && scope && navigationLanguage(provider, scope.file.filePath)
    let result: LanguageNavigationResult = { kind: 'unavailable' }
    const documents =
      provider && scope && languageId
        ? captureMonacoLanguageNavigationDocuments(
            scope,
            model,
            monaco,
            (path) => navigationLanguage(provider, path),
            languageId
          )
        : undefined
    if (!provider || !scope || !documents) {
      return
    }
    const modelVersion = model.getVersionId()
    const requestId = createNonSecureContextUuid()
    const workspace = {
      workspaceId: scope.file.worktreeId,
      runtimeEnvironmentId: scope.operation.provenance.generation.route.runtimeEnvironmentId,
      expectedEnvironmentPairingRevision:
        scope.operation.provenance.generation.runtimePairingRevision
    }
    openScopes.set(JSON.stringify(workspace), { ownerKey: scope.ownerKey, workspace })
    const cancellation = token.onCancellationRequested(() => {
      void languageNavigationCancel({ requestId }).catch(() => undefined)
    })
    try {
      result = await languageNavigationQuery({
        ...workspace,
        providerId: provider.id,
        relativePath: scope.relativePath,
        position: { line: position.lineNumber - 1, character: position.column - 1 },
        kind,
        ...(context ? { includeDeclaration: context.includeDeclaration } : {}),
        documents: [...documents.values()],
        requestId
      })
    } catch {
      // A language server can exit while an editor action is running.
    } finally {
      cancellation.dispose()
    }
    if (
      disposed ||
      token.isCancellationRequested ||
      model.isDisposed() ||
      model.getVersionId() !== modelVersion ||
      JSON.stringify(provider) !==
        JSON.stringify(providers.find((candidate) => navigationLanguage(candidate, model.uri.path)))
    ) {
      return
    }
    try {
      scope.operation.assertCurrent()
    } catch {
      return
    }
    reportAvailability(workspace, result)
    return { result, scope, documents }
  }

  async function query(
    kind: LanguageNavigationQuery['kind'],
    model: Monaco.editor.ITextModel,
    position: Monaco.Position,
    token: Monaco.CancellationToken,
    context?: Monaco.languages.ReferenceContext
  ): Promise<Monaco.languages.Location[] | undefined> {
    const answer = await request(kind, model, position, token, context)
    if (answer && answer.result.kind === 'ok') {
      const currentLocations = locations.toLocations(
        answer.scope,
        model,
        answer.result.locations,
        answer.documents
      )
      if (kind !== 'definition' || currentLocations.length > 0) {
        return currentLocations
      }
    }
    try {
      return await fallbackMonacoNavigation(monaco, kind, model, position, token, context)
    } catch {
      // Monaco's worker may have retired when its last model closed.
      return undefined
    }
  }

  async function hover(
    model: Monaco.editor.ITextModel,
    position: Monaco.Position,
    token: Monaco.CancellationToken
  ): Promise<Monaco.languages.Hover | undefined> {
    const answer = await request('hover', model, position, token)
    const value = answer?.result.kind === 'ok' ? answer.result.hover : undefined
    if (!value?.markdown.trim()) {
      return
    }
    const toPosition = (at: LanguageNavigationPosition): Monaco.Position =>
      new monaco.Position(at.line + 1, at.character + 1)
    return {
      contents: [{ value: value.markdown }],
      ...(value.range
        ? {
            range: new monaco.Range(
              toPosition(value.range.start).lineNumber,
              toPosition(value.range.start).column,
              toPosition(value.range.end).lineNumber,
              toPosition(value.range.end).column
            )
          }
        : {})
    }
  }

  const refresh = async (): Promise<void> => {
    const sequence = ++refreshSequence
    let next: LanguageNavigationProviderMetadata[]
    try {
      next = normalizeProviders(await languageServersList())
    } catch {
      return
    }
    if (disposed || sequence !== refreshSequence) {
      return
    }
    providers = next
    const extensions = [...new Set(providers.flatMap((provider) => provider.extensions))].sort()
    if (extensions.join(',') === registeredExtensions.join(',')) {
      return
    }
    registeredExtensions = extensions
    for (const subscription of selectors.splice(0)) {
      subscription.dispose()
    }
    const selector = extensions.flatMap((extension) =>
      ['file', 'vscode-remote'].map((scheme) => ({
        scheme,
        pattern: `**/*${extension.replace(/[a-z]/g, (char) => `[${char}${char.toUpperCase()}]`)}`,
        exclusive: true
      }))
    )
    if (selector.length > 0) {
      // Monaco otherwise merges the worktree result with its sandbox worker's open-model results.
      selectors.push(
        monaco.languages.registerReferenceProvider(selector, {
          provideReferences: (model, position, context, token) =>
            query('references', model, position, token, context)
        }),
        monaco.languages.registerDefinitionProvider(selector, {
          provideDefinition: (model, position, token) => query('definition', model, position, token)
        }),
        monaco.languages.registerImplementationProvider(selector, {
          provideImplementation: (model, position, token) =>
            query('implementation', model, position, token)
        }),
        monaco.languages.registerHoverProvider(selector, {
          provideHover: (model, position, token) => hover(model, position, token)
        })
      )
    }
  }

  const stopWatching = plugins.onChanged(() => void refresh())
  void refresh()
  return () => {
    disposed = true
    stopWatching()
    stopWatchingFiles()
    for (const [key, { workspace }] of openScopes) {
      releaseScope(key, workspace)
    }
    for (const subscription of selectors) {
      subscription.dispose()
    }
    locations.dispose()
    disposeHistory()
  }
}
