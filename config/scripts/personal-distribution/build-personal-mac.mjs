import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { resolvePnpmCliInvocation } from '../tool-invocation/pnpm-cli-invocation.mjs'

const root = resolve(import.meta.dirname, '../../..')
const templateDir = join(root, 'out', 'orcad-template')
const manifest = join(templateDir, 'orcad-template.json')
const sourceMarker = join(templateDir, '.personal-source-commit')

function readTrimmed(path) {
  return existsSync(path) ? readFileSync(path, 'utf8').trim() : ''
}

export function assertPersonalOrcadTemplate(currentCommit) {
  if (!existsSync(manifest)) {
    throw new Error(
      'Personal macOS builds require out/orcad-template. Download the artifact from the matching Personal Linux orcad template workflow run.'
    )
  }
  const templateCommit = readTrimmed(sourceMarker)
  if (templateCommit !== currentCommit) {
    throw new Error(
      `Personal orcad template commit ${templateCommit || 'is missing'}; expected ${currentCommit}. Download the artifact built from this checkout.`
    )
  }
}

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
