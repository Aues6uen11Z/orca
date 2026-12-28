import type { JournalProviderHistoryPages } from './provider-history/journal-provider-history-pages'

let historyPages: Promise<JournalProviderHistoryPages> | undefined
export const loadHistoryPages = () =>
  (historyPages ??= import('./provider-history/journal-provider-history-pages').then(
    (module) => new module.JournalProviderHistoryPages()
  ))
export const loadLegacyProofReply = () => import('./legacy-retirement/journal-legacy-proof-reply')
export const loadPrepareEmptyConversion = () =>
  import('./conversion/journal-sql-reader-empty-conversion')
export const loadConversionStorage = () => import('./conversion/journal-conversion-storage')
