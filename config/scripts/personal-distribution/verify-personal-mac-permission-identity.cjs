const { execFileSync, spawnSync } = require('node:child_process')
const { join, resolve } = require('node:path')

const PERSONAL_SIGNING_ROOT_SHA1 = '3be631bb75617476565b6f850943ae3611654f05'
const PERMISSION_CLIENTS = [
  ['', 'com.stablyai.orca'],
  ['Contents/Resources/Orca Computer Use.app', 'com.stablyai.orca.computer-use'],
  ['Contents/Helpers/Orca Agents.app', 'com.stablyai.orca']
]

function verifyPersonalMacPermissionIdentity(bundlePath, identifier) {
  const requirement = `identifier ${JSON.stringify(identifier)} and certificate root = H"${PERSONAL_SIGNING_ROOT_SHA1}"`
  execFileSync('codesign', ['--verify', '--strict', '-R', `=${requirement}`, bundlePath], {
    stdio: ['ignore', 'pipe', 'pipe']
  })
  const result = spawnSync('codesign', ['-d', '-r-', bundlePath], { encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(`Cannot read permission identity for ${bundlePath}: ${result.stderr}`)
  }
  const declared = `${result.stdout}\n${result.stderr}`.match(/^designated => (.+)$/m)?.[1]
  if (declared !== requirement) {
    throw new Error(
      `Unstable macOS permission identity for ${bundlePath}: ${declared ?? 'missing requirement'}`
    )
  }
  return { identifier, requirement }
}

function verifyPersonalMacPermissionIdentities(appPath) {
  if (process.platform !== 'darwin') {
    throw new Error('Personal macOS permission identities must be verified on macOS')
  }
  execFileSync('codesign', ['--verify', '--deep', '--strict', appPath], {
    stdio: ['ignore', 'pipe', 'pipe']
  })
  return PERMISSION_CLIENTS.map(([relativePath, identifier]) =>
    verifyPersonalMacPermissionIdentity(join(appPath, relativePath), identifier)
  )
}

module.exports = { verifyPersonalMacPermissionIdentities, verifyPersonalMacPermissionIdentity }

if (require.main === module) {
  const appPath = process.argv[2]
  if (!appPath) {
    throw new Error('Usage: verify-personal-mac-permission-identity.cjs <Orca.app>')
  }
  const identities = verifyPersonalMacPermissionIdentities(resolve(appPath))
  console.log(
    `[personal-permission-identity] verified ${identities.length} stable signing identities`
  )
  console.log(JSON.stringify(identities))
}
