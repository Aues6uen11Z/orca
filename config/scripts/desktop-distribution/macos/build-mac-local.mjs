import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { resolvePnpmCliInvocation } from '../../tool-invocation/pnpm-cli-invocation.mjs'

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

/** Personal builds sit one major above main, above every release cut from it, so they can take over a host an official build updated. */
export function personalBaseVersion(version) {
  return version.replace(/^(\d+)\.(\d+)\.(\d+)/, (_, major) => `${Number(major) + 1}.0.0`)
}

export function getLocalBuildIdentity(kind = 'local') {
  const packageJson = JSON.parse(readFileSync(resolve('package.json'), 'utf8'))
  const commit = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
    encoding: 'utf8'
  }).trim()
  const base = kind === 'personal' ? personalBaseVersion(packageJson.version) : packageJson.version
  return {
    commit,
    version: createLocalBuildVersion(base, Date.now(), commit, kind)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const identity = getLocalBuildIdentity(
    process.env.ORCA_PERSONAL_BUILD === '1' ? 'personal' : 'local'
  )
  const pnpm = resolvePnpmCliInvocation()
  console.log(`[build:mac] local update version ${identity.version}`)
  execFileSync(
    pnpm.command,
    [
      ...pnpm.prefixArgs,
      'exec',
      'electron-builder',
      '--config',
      'config/electron-builder.config.cjs',
      '--mac',
      // A local build never publishes; on CI electron-builder would otherwise try without a token.
      ...(process.argv.includes('--publish') ? [] : ['--publish', 'never']),
      ...process.argv.slice(2)
    ],
    {
      env: {
        ...process.env,
        ORCA_BUILD_COMMIT: identity.commit,
        ORCA_LOCAL_BUILD_VERSION: identity.version
      },
      shell: pnpm.shell,
      stdio: 'inherit'
    }
  )
}
