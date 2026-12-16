import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { resolvePnpmCliInvocation } from '../tool-invocation/pnpm-cli-invocation.mjs'
import { assertPersonalOrcadTemplate } from './personal-orcad-template.mjs'
export { assertPersonalOrcadTemplate } from './personal-orcad-template.mjs'

const root = resolve(import.meta.dirname, '../../..')

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  if (process.platform !== 'darwin') {
    throw new Error('Personal macOS builds must run on macOS.')
  }
  const currentCommit = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8'
  }).trim()
  assertPersonalOrcadTemplate(currentCommit)
  if (process.arch !== 'arm64' && process.arch !== 'x64') {
    throw new Error(`Personal macOS builds do not support ${process.arch}.`)
  }
  const pnpm = resolvePnpmCliInvocation()
  execFileSync(pnpm.command, [...pnpm.prefixArgs, 'run', 'build:mac', `--${process.arch}`], {
    cwd: root,
    env: {
      ...process.env,
      ORCA_PERSONAL_BUILD: '1',
      ORCA_REQUIRE_ORCAD_TEMPLATE: '1'
    },
    shell: pnpm.shell,
    stdio: 'inherit'
  })
}
