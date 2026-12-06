/** Personal builds update from their own fork's latest release; the official repositories never apply to them. */
export const PERSONAL_RELEASE_REPO = 'Aues6uen11Z/orca'

export function isPersonalBuildVersion(version: string): boolean {
  return /^2\.0\.0-personal\.\d+\.[0-9a-f]{7,40}$/.test(version)
}

/** The generic feed a packaged build checks: the fork's latest release for personal builds, the official one otherwise. */
export function releaseUpdateFeedUrl(version: string): string {
  const repo = isPersonalBuildVersion(version) ? PERSONAL_RELEASE_REPO : 'stablyai/orca'
  return `https://github.com/${repo}/releases/latest/download`
}
