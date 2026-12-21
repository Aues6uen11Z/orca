import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { ConnectorCloudStore } from './connector-cloud-install'
import type { ThreadMuteDeps } from './connector-thread-mute'
import { threadMuteSaves, threadMuteSaving } from './connector-thread-mute-saves'
import { readThreadMute } from '../external-conversations/external-conversation-link-writes'
import { CONNECTOR_CLOUD_MENTIONED_FEATURE } from '../../shared/connector-cloud-features'

/** A bot thread's mute as its link keeps it. */
export function threadMuteDeps(
  runtime: OrcaRuntimeService,
  store: ConnectorCloudStore
): ThreadMuteDeps {
  return {
    waiting: new Map(),
    read: (key) => readThreadMute(store, key),
    write: threadMuteSaves(store),
    saving: threadMuteSaving,
    // Not known yet (no client runs): keep muting; only a cloud known to lack it lets replies on.
    mentionsKnown: () =>
      runtime.getConnectorCloud()?.cloudFeatures()?.has(CONNECTOR_CLOUD_MENTIONED_FEATURE) ?? true,
    queued: (key, work) =>
      runtime.getExternalConversationSeam()?.queued(key, work) ??
      Promise.resolve(work?.()).then(() => undefined)
  }
}
