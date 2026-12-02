import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type {
  LanguageNavigationRelease,
  LanguageNavigationResult
} from '../../../../../shared/language-navigation/language-navigation-contract'

export function createLanguageNavigationNotices() {
  const reported = new Map<string, string>()
  return (workspace: LanguageNavigationRelease, result: LanguageNavigationResult): void => {
    const key = JSON.stringify(workspace)
    if (result.kind === 'ok') {
      reported.delete(key)
      return
    }
    if (!result.reason || reported.get(key) === result.reason) {
      return
    }
    if (reported.size >= 64) {
      const oldest = reported.keys().next().value
      if (oldest !== undefined) {
        reported.delete(oldest)
      }
    }
    reported.set(key, result.reason)
    toast.error(
      result.reason === 'gopls-missing'
        ? translate(
            'editor.languageNavigation.goplsMissing',
            'Install gopls on this workspace’s host, then retry code navigation.'
          )
        : result.reason === 'go-missing'
          ? translate(
              'editor.languageNavigation.goMissing',
              'Install Go on this workspace’s host, then retry code navigation.'
            )
          : result.reason === 'pyright-missing'
            ? translate(
                'editor.languageNavigation.pyrightMissing',
                'Install pyright on this workspace’s host (npm i -g pyright), then retry code navigation.'
              )
            : translate(
                'editor.languageNavigation.serverUnavailable',
                'Code navigation could not complete on this workspace’s host. Check its language server and retry.'
              )
    )
  }
}
