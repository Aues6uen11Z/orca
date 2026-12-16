import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../../..')
const templateDir = join(root, 'out', 'orcad-template')

export function assertPersonalOrcadTemplate(currentCommit) {
  if (!existsSync(join(templateDir, 'orcad-template.json'))) {
    throw new Error('Personal builds require the orcad template built from this checkout.')
  }
  const marker = join(templateDir, '.personal-source-commit')
  const templateCommit = existsSync(marker) ? readFileSync(marker, 'utf8').trim() : ''
  if (templateCommit !== currentCommit) {
    throw new Error(
      `Personal orcad template commit ${templateCommit || 'is missing'}; expected ${currentCommit}. Download the artifact built from this checkout.`
    )
  }
}
