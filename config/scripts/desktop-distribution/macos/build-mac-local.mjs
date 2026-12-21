import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { resolvePnpmCliInvocation } from '../../tool-invocation/pnpm-cli-invocation.mjs'
import { getLocalBuildIdentity } from '../local-build-identity.mjs'
export {
  createLocalBuildVersion,
  personalBaseVersion,
  getLocalBuildIdentity
} from '../local-build-identity.mjs'

export function buildMacLocalElectronBuilderArgs({
  env = process.env,
  hostArch = process.arch,
  extraArgs = []
} = {}) {
  const args = [
    'exec',
    'electron-builder',
    '--config',
    'config/electron-builder.config.cjs',
    '--mac'
  ]
  const hasExplicitArch = extraArgs.some(
    (arg) => arg === '--x64' || arg === '--arm64' || arg === '--universal'
  )
  const configuredBunAot = env.ORCA_BUNDLED_BUN_AOT_RUNTIME?.trim()
  // Restrict to host arch unless the configured path explicitly provides both macOS slices.
  // Explicit target names (`dmg zip`) prevent electron-builder from expanding `mac.target` back to both arches.
  if (!hasExplicitArch && configuredBunAot && !configuredBunAot.includes('${arch}')) {
    const resolved = resolve(configuredBunAot)
    const hasBothMacSlices =
      existsSync(resolved) &&
      lstatSync(resolved).isDirectory() &&
      existsSync(join(resolved, 'orca-runtime-darwin-x64')) &&
      existsSync(join(resolved, 'orca-runtime-darwin-arm64'))
    if (!hasBothMacSlices && (hostArch === 'x64' || hostArch === 'arm64')) {
      args.push('dmg', 'zip', `--${hostArch}`)
    }
  }
  args.push(...extraArgs)
  return args
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const identity = getLocalBuildIdentity(
    process.env.ORCA_PERSONAL_BUILD === '1' ? 'personal' : 'local'
  )
  const pnpm = resolvePnpmCliInvocation()
  const version = process.env.ORCA_LOCAL_BUILD_VERSION?.trim() || identity.version
  console.log(`[build:mac] local update version ${version}`)
  execFileSync(
    pnpm.command,
    [
      ...pnpm.prefixArgs,
      // A local build never publishes; on CI electron-builder would otherwise try without a token.
      ...buildMacLocalElectronBuilderArgs({
        extraArgs: [
          ...(process.argv.includes('--publish') ? [] : ['--publish', 'never']),
          ...process.argv.slice(2)
        ]
      })
    ],
    {
      env: {
        ...process.env,
        ORCA_BUILD_COMMIT: process.env.ORCA_BUILD_COMMIT?.trim() || identity.commit,
        ORCA_LOCAL_BUILD_VERSION: version
      },
      shell: pnpm.shell,
      stdio: 'inherit'
    }
  )
}
