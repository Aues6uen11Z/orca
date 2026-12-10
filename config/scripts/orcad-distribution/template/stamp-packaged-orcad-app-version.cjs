const { createHash } = require('node:crypto')
const { existsSync, lstatSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const {
  isValidAppVersion
} = require('../../../../src/shared/app-lifecycle/identity/app-version.ts')
const {
  ORCAD_CLI_PACKAGE_FILENAME,
  ORCAD_TEMPLATE_MANIFEST_FILENAME,
  isSafeOrcadPackagedCommonPath
} = require('../../../../src/shared/remote-runtime/orcad-distribution/orcad-artifacts.ts')

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function stampPackagedOrcadAppVersion(resourcesDir, version) {
  const templateDir = join(resourcesDir, 'orcad-template')
  if (!existsSync(templateDir)) {
    return false
  }
  if (!isValidAppVersion(version)) {
    throw new Error(`Invalid packaged orcad app version: ${version}`)
  }
  const manifestPath = join(templateDir, ORCAD_TEMPLATE_MANIFEST_FILENAME)
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const sharedPath = manifest.packagedCommonPaths?.[ORCAD_CLI_PACKAGE_FILENAME]
  if (sharedPath !== undefined && !isSafeOrcadPackagedCommonPath(sharedPath)) {
    throw new Error('Invalid packaged orcad app-version resource path')
  }
  const packagePath = join(
    sharedPath === undefined ? templateDir : resourcesDir,
    ...(sharedPath ?? ORCAD_CLI_PACKAGE_FILENAME).split('/')
  )
  if (!lstatSync(packagePath).isFile()) {
    throw new Error('Packaged orcad app-version metadata must be a regular file')
  }
  const bytes = readFileSync(packagePath)
  if (manifest.commonSha256?.[ORCAD_CLI_PACKAGE_FILENAME] !== sha256(bytes)) {
    throw new Error('Packaged orcad app-version metadata checksum mismatch')
  }
  const metadata = JSON.parse(bytes.toString('utf8'))
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new Error('Invalid packaged orcad app-version metadata')
  }
  if (metadata.version === version) {
    return false
  }
  const stamped = `${JSON.stringify({ ...metadata, version }, null, 2)}\n`
  manifest.commonSha256[ORCAD_CLI_PACKAGE_FILENAME] = sha256(stamped)
  writeFileSync(packagePath, stamped)
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  return true
}

module.exports = { stampPackagedOrcadAppVersion }
