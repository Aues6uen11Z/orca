import { app } from 'electron'
import {
  isPersonalBuildVersion,
  releaseUpdateFeedUrl
} from '../../../shared/updater/personal-update-feed'
import { holdForDaemonProtocol } from './updater-daemon-protocol-hold'
import { getReleaseDownloadUrl } from './updater-release-readiness'
import { isMissingUpdateManifestFailure } from './updater-fallback'
import { resolveDefaultReleaseFeed } from './resolve-default-release-feed'
import type { CheckFailureSource } from '../lifecycle/updater-state'
import type { UpdateCheckVariant } from '../lifecycle/updater-types'
import { UpdaterInstallExecution } from '../lifecycle/updater-install-execution'
import { getGenericUpdateFeedOptions } from '../updater-generic-feed-options'

export abstract class UpdaterReleaseFeed extends UpdaterInstallExecution {
  protected clearPrereleaseFallbackContextIfSettled(): void {
    if (
      this.pendingPrereleaseFallback?.fallbackResultHandled &&
      !this.pendingPrereleaseFallback.suppressedPrimaryPromiseFailureKey &&
      !this.pendingPrereleaseFallback.suppressedPrimaryEventFailure &&
      !this.pendingPrereleaseFallback.suppressedFallbackPromiseFailureKey &&
      !this.pendingPrereleaseFallback.suppressedFallbackEventFailureKey
    ) {
      this.clearPrereleaseFallbackContext()
    }
  }

  protected getMissingManifestPrereleaseFallbackUserInitiated(): boolean | null {
    if (
      !this.pendingPrereleaseFallback?.retryLaunched ||
      this.pendingPrereleaseFallback.fallbackResultHandled
    ) {
      return null
    }
    return this.pendingPrereleaseFallback.userInitiated
  }

  protected markMissingManifestPrereleaseFallbackChecking(): void {
    if (
      !this.pendingPrereleaseFallback?.retryLaunched ||
      this.pendingPrereleaseFallback.fallbackResultHandled
    ) {
      return
    }
    this.pendingPrereleaseFallback.fallbackCheckingForUpdateSeen = true
  }

  protected consumeMissingManifestPrereleaseFallbackResult(): { userInitiated: boolean } | null {
    if (
      !this.pendingPrereleaseFallback?.retryLaunched ||
      this.pendingPrereleaseFallback.fallbackResultHandled
    ) {
      return null
    }
    const result = { userInitiated: this.pendingPrereleaseFallback.userInitiated }
    this.pendingPrereleaseFallback.fallbackResultHandled = true
    this.clearPrereleaseFallbackContextIfSettled()
    return result
  }

  protected markMissingManifestPrereleaseFallbackPromiseHandled(message: string): void {
    if (
      !this.pendingPrereleaseFallback?.retryLaunched ||
      this.pendingPrereleaseFallback.fallbackResultHandled
    ) {
      return
    }
    this.pendingPrereleaseFallback.suppressedFallbackEventFailureKey = this.getCheckFailureKey(
      message,
      this.pendingPrereleaseFallback.userInitiated
    )
  }

  protected async pinDefaultReleaseFeed(
    variant: UpdateCheckVariant = 'default'
  ): Promise<'ready' | 'not-available'> {
    const attemptId = this.activeUpdateCheckAttemptId
    // Pin the concrete tag because latest/download can move between check and download; stable checks exclude prereleases.
    const currentVersion = app.getVersion()
    const team = this.getTeamUpdatePolicy?.()
    if (isPersonalBuildVersion(currentVersion)) {
      const url = releaseUpdateFeedUrl(currentVersion)
      console.info(`[updater] personal release feed pinned: current=${currentVersion} → ${url}`)
      this.clearPrereleaseFallbackContext()
      this.clearPublishingWindowLastGoodCheck()
      this.pinTeamApprovedReleaseFeed(url, team, [])
      return 'ready'
    }
    let resolved
    try {
      resolved = await resolveDefaultReleaseFeed({
        currentVersion,
        team,
        variant,
        includePrerelease: this.includePrereleaseActive,
        memberChannel: this.getReleaseChannelOverride?.() ?? null,
        ignoreDelay: this.ignoreUpdateDelayOnce,
        getUpdateDelayDays: this.getUpdateDelayDays,
        isStillActive: () => attemptId !== null && this.isActiveUpdateCheckAttempt(attemptId),
        onPolicyResolved: ({ includePrerelease }) => {
          this.configureTeamReleaseChannel(team, includePrerelease)
          this.ignoreUpdateDelayOnce = false
        },
        onDelayResolved: (delayedUpdate) => {
          this.delayedUpdate = delayedUpdate
        }
      })
    } catch (error) {
      this.clearPrereleaseFallbackContext()
      this.clearPublishingWindowLastGoodCheck()
      throw error
    }
    if (resolved.kind === 'cancelled') {
      return 'not-available'
    }
    if (resolved.kind === 'not-available') {
      this.clearPrereleaseFallbackContext()
      this.clearPublishingWindowLastGoodCheck()
      return resolved.daemonProtocolHeldTag
        ? holdForDaemonProtocol(resolved.daemonProtocolHeldTag, currentVersion)
        : 'not-available'
    }
    this.pendingPrereleaseFallback = resolved.prereleaseFallback
    if (resolved.lastGoodTag) {
      // While the newest tag publishes, a verified last-good feed lets electron-updater emit a real result.
      this.publishingWindowLastGoodCheck = { lastGoodTag: resolved.lastGoodTag }
      console.info(
        `[updater] release feed pinned to last-good: current=${currentVersion} includePrerelease=${resolved.includePrerelease} → ${resolved.url}`
      )
    } else {
      this.clearPublishingWindowLastGoodCheck()
      const label =
        resolved.source === 'stable-fallback'
          ? `stable fallback feed pinned: current=${currentVersion}`
          : `release feed pinned: current=${currentVersion} includePrerelease=${resolved.includePrerelease}`
      console.info(`[updater] ${label} → ${resolved.url}`)
    }
    this.pinTeamApprovedReleaseFeed(resolved.url, team, resolved.tags)
    return 'ready'
  }

  protected retryPrereleaseFallbackAfterMissingManifest(
    message: string,
    userInitiated: boolean | undefined,
    source: CheckFailureSource,
    failureKey: string,
    sourceError?: unknown
  ): boolean {
    if (
      !this.pendingPrereleaseFallback ||
      this.pendingPrereleaseFallback.retryLaunched ||
      !isMissingUpdateManifestFailure(message)
    ) {
      return false
    }
    const attemptId = this.activeUpdateCheckAttemptId
    if (attemptId === null) {
      return false
    }
    // A published tag may lack its manifest briefly; retry once on the previous feed for normal not-available handling.
    this.pendingPrereleaseFallback.retryLaunched = true
    this.pendingPrereleaseFallback.userInitiated = Boolean(userInitiated)
    this.pendingPrereleaseFallback.suppressedPrimaryPromiseFailureKey =
      source === 'event' ? failureKey : null
    this.pendingPrereleaseFallback.suppressedPrimaryEventFailure =
      source === 'promise' ? { failureKey, error: sourceError } : null
    this.pendingPrereleaseFallback.fallbackCheckingForUpdateSeen = false
    const { primaryTag, fallbackTag } = this.pendingPrereleaseFallback
    const url = getReleaseDownloadUrl(fallbackTag)
    console.info(
      `[updater] prerelease manifest missing for ${primaryTag}; retrying once against ${url}`
    )
    const autoUpdater = this.getAutoUpdater()
    autoUpdater.setFeedURL(getGenericUpdateFeedOptions(url))
    this.userInitiatedCheck = Boolean(userInitiated)
    this.backgroundCheckLaunchPending = !userInitiated
    this.armUpdateCheckStallTimer(attemptId)
    this.markUpdateCheckLaunched(attemptId)
    void autoUpdater
      .checkForUpdates()
      .then(() => this.handleSettledUpdateCheckPromise(attemptId))
      .catch((err) => {
        if (!this.isActiveUpdateCheckAttempt(attemptId)) {
          return
        }
        const fallbackMessage = String(err?.message ?? err)
        if (userInitiated) {
          this.userInitiatedCheck = false
        } else {
          this.backgroundCheckLaunchPending = false
        }
        this.markMissingManifestPrereleaseFallbackPromiseHandled(fallbackMessage)
        this.consumeMissingManifestPrereleaseFallbackResult()
        void this.sendCheckFailureStatus(fallbackMessage, userInitiated, 'fallback-promise', err)
      })
    return true
  }
}
