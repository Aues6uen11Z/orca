import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { getLocalBuildIdentity } from '../desktop-distribution/local-build-identity.mjs'
import { resolvePnpmCliInvocation } from '../tool-invocation/pnpm-cli-invocation.mjs'
import { assertPersonalOrcadTemplate } from './personal-orcad-template.mjs'

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  if (process.platform !== 'win32' || process.arch !== 'x64') {
    throw new Error('Personal Windows builds require a Windows x64 host.')
  }
  const root = resolve(import.meta.dirname, '../../..')
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8'
  }).trim()
  assertPersonalOrcadTemplate(commit)
  const cscLink = process.env.WIN_CSC_LINK || process.env.CSC_LINK
  const cscKeyPassword = process.env.CSC_KEY_PASSWORD
  if (!cscLink || !cscKeyPassword) {
    throw new Error(
      'Personal Windows builds must be code signed: set WIN_CSC_LINK (base64 PFX) and CSC_KEY_PASSWORD.'
    )
  }
  const identity = getLocalBuildIdentity('personal')
  const pnpm = resolvePnpmCliInvocation()
  const env = {
    ...process.env,
    ORCA_PERSONAL_BUILD: '1',
    ORCA_REQUIRE_ORCAD_TEMPLATE: '1',
    ORCA_LOCAL_BUILD_VERSION: identity.version,
    ORCA_BUILD_COMMIT: identity.commit,
    ORCA_WINDOWS_SIGNING_PROVIDER: 'self-signed',
    CSC_IDENTITY_AUTO_DISCOVERY: 'false',
    // No timestamp authority dependency: the signature is valid for the owner certificate's own lifetime.
    ELECTRON_BUILDER_OFFLINE: 'true'
  }
  for (const args of [
    ['run', 'build:desktop'],
    ['run', 'build:native'],
    ['run', 'ensure:electron-runtime'],
    [
      'exec',
      'electron-builder',
      '--config',
      'config/electron-builder.config.cjs',
      '--win',
      'nsis',
      '--x64',
      '--publish',
      'never'
    ]
  ]) {
    execFileSync(pnpm.command, [...pnpm.prefixArgs, ...args], {
      cwd: root,
      env,
      shell: pnpm.shell,
      stdio: 'inherit'
    })
  }
}
