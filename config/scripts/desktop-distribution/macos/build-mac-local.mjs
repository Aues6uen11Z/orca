import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { resolvePnpmCliInvocation } from '../../tool-invocation/pnpm-cli-invocation.mjs'
import { getLocalBuildIdentity } from '../local-build-identity.mjs'
export {
  createLocalBuildVersion,
  personalBaseVersion,
  getLocalBuildIdentity
} from '../local-build-identity.mjs'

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
