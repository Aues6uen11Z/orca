import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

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
  const packageManager = process.env.npm_execpath
  if (!packageManager) {
    throw new Error('Run personal macOS packaging through pnpm build:personal:mac.')
  }
  const packageManagerIsScript = /\.[cm]?js$/i.test(packageManager)
  execFileSync(
    packageManagerIsScript ? process.execPath : packageManager,
    [...(packageManagerIsScript ? [packageManager] : []), 'run', 'build:mac'],
    {
      cwd: root,
      env: {
        ...process.env,
        ORCA_PERSONAL_BUILD: '1',
        ORCA_REQUIRE_ORCAD_TEMPLATE: '1'
      },
      stdio: 'inherit'
    }
  )
}
