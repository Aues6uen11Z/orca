import type { JournalProviderHistoryPages } from './journal-provider-history-pages'

let historyPages: Promise<JournalProviderHistoryPages> | undefined
export const loadHistoryPages = () =>
  (historyPages ??= import('./journal-provider-history-pages').then(
    (module) => new module.JournalProviderHistoryPages()
  ))
export const loadLegacyProofReply = () => import('./journal-legacy-proof-reply')
export const loadPrepareEmptyConversion = () => import('./journal-sql-reader-empty-conversion')
export const loadConversionStorage = () => import('./journal-conversion-storage')
