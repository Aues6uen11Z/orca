import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const { stampPackagedOrcadAppVersion } = createRequire(import.meta.url)(
  './stamp-packaged-orcad-app-version.cjs'
)

it('stamps the deployed app version without losing source identity or resealing changed metadata', () => {
  const resourcesDir = mkdtempSync(join(tmpdir(), 'orca-template-version-'))
  const templateDir = join(resourcesDir, 'orcad-template')
  const packagePath = join(templateDir, 'out', 'package.json')
  const manifestPath = join(templateDir, 'orcad-template.json')
  const version = '2.0.0-personal.1796897112611.ddfb5995c27d'
  try {
    mkdirSync(join(templateDir, 'out'), { recursive: true })
    const bytes = JSON.stringify({
      type: 'commonjs',
      private: true,
      version: '1.4.214',
      commit: 'ddfb5995c27dac3f2877d044b2ddb00c64ee62ad'
    })
    writeFileSync(packagePath, bytes)
    writeFileSync(
      manifestPath,
      JSON.stringify({
        schemaVersion: 3,
        commonSha256: {
          'out/package.json': createHash('sha256').update(bytes).digest('hex'),
          'orcad.js': 'a'.repeat(64)
        },
        targets: {}
      })
    )
    stampPackagedOrcadAppVersion(resourcesDir, version)
    expect(JSON.parse(readFileSync(packagePath, 'utf8'))).toEqual({
      type: 'commonjs',
      private: true,
      version: '2.0.0-personal.1796897112611.ddfb5995c27d',
      commit: 'ddfb5995c27dac3f2877d044b2ddb00c64ee62ad'
    })
    expect(JSON.parse(readFileSync(manifestPath, 'utf8'))).toEqual({
      schemaVersion: 3,
      commonSha256: {
        'out/package.json': 'a557ec85b1d957a8942ccb61edc14d47b1221a8f3d64e0dcf8918331c85143a2',
        'orcad.js': 'a'.repeat(64)
      },
      targets: {}
    })
    const manifest = readFileSync(manifestPath, 'utf8')
    writeFileSync(packagePath, '{}')
    expect(() => stampPackagedOrcadAppVersion(resourcesDir, version)).toThrow(
      'metadata checksum mismatch'
    )
    expect(readFileSync(manifestPath, 'utf8')).toBe(manifest)
  } finally {
    rmSync(resourcesDir, { recursive: true, force: true })
  }
})
