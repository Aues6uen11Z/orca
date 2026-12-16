import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export function createLocalBuildVersion(baseVersion, timestamp, commit, kind = 'local') {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(baseVersion)) {
    throw new Error(`Package version is not valid semver: ${baseVersion}`)
  }
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0) {
    throw new Error('Local build timestamp is invalid.')
  }
  const sanitizedCommit = commit.replace(/[^0-9A-Za-z-]/g, '').slice(0, 12)
  if (!sanitizedCommit) {
    throw new Error('Git commit identity is empty.')
  }
  if (!/^[a-z][a-z0-9-]*$/.test(kind)) {
    throw new Error(`Local build kind is invalid: ${kind}`)
  }
  const suffix = `${kind}.${timestamp}.${sanitizedCommit}`
  return baseVersion.includes('-') ? `${baseVersion}.${suffix}` : `${baseVersion}-${suffix}`
}

// Personal builds must sort above official versions on existing installations.
export function personalBaseVersion(version) {
  return version.replace(/^(\d+)\.(\d+)\.(\d+)/, (_, major) => `${Number(major) + 1}.0.0`)
}

export function getLocalBuildIdentity(kind = 'local') {
  const packageJson = JSON.parse(readFileSync(resolve('package.json'), 'utf8'))
  const commit = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
    encoding: 'utf8'
  }).trim()
  const base = kind === 'personal' ? personalBaseVersion(packageJson.version) : packageJson.version
  const supplied = process.env.ORCA_LOCAL_BUILD_VERSION
  let timestamp = Date.now()
  if (supplied) {
    const prefix = `${base}${base.includes('-') ? '.' : '-'}${kind}.`
    timestamp = Number(supplied.slice(prefix.length, -(commit.length + 1)))
    if (supplied !== createLocalBuildVersion(base, timestamp, commit, kind)) {
      throw new Error('Supplied local build version does not match this checkout.')
    }
  }
  return { commit, version: createLocalBuildVersion(base, timestamp, commit, kind) }
}
