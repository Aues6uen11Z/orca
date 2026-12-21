import type { SecretStore } from '../../shared/secure-storage/secret-store'
import { isPersonalBuildVersion } from '../../shared/updater/personal-update-feed'
import { ElectronSecretStore } from './electron-secret-store'
import { PersonalFileSecretStore } from './personal-file-secret-store'

/** Personal builds avoid the per-update login-keychain ACL prompt by keeping their own file key. */
export function createDesktopSecretStore(version: string): SecretStore {
  return isPersonalBuildVersion(version) ? new PersonalFileSecretStore() : new ElectronSecretStore()
}
