import { randomBytes } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { hardenExistingSecureFile } from '../../shared/secure-storage/secure-file'
import { classifyUnenvelopedCredential } from '../../shared/secure-storage/secret-at-rest-protection'
import type {
  SecretSealing,
  SecretStore,
  SecretStoreFormat
} from '../../shared/secure-storage/secret-store'
import {
  decodeMasterKey,
  publishRecordExclusively,
  readStoredRecord
} from '../orcad/credentials/orcad-secret-key-record'
import {
  deriveOrcadSealingKey,
  isOrcadSecretCiphertext,
  openOrcadSecret,
  ORCAD_MASTER_KEY_BYTES,
  orcadSealingKeyCheck,
  sealOrcadSecret
} from '../orcad/credentials/orcad-secret-sealing'
import { guardedSafeStorage, safeStorageWithheldReason } from './safe-storage-availability'

export const PERSONAL_SECRET_KEY_FILE_NAME = 'personal-secret-store.json'

type KeyState = { kind: 'ready'; key: Buffer } | { kind: 'unavailable'; reason: string }

export type PersonalFileSecretStoreOptions = {
  keyFilePath?: string
  legacyDecrypt?: (cipher: Buffer) => string
  legacyDecryptAsync?: (cipher: Buffer) => Promise<string>
}

function defaultLegacyDecrypt(cipher: Buffer): string {
  const withheld = safeStorageWithheldReason()
  if (withheld !== null) {
    throw new Error(`secrets_unavailable: ${withheld}`)
  }
  if (!guardedSafeStorage.isEncryptionAvailable()) {
    throw new Error('secrets_unseal_failed')
  }
  return guardedSafeStorage.decryptString(cipher)
}

async function defaultLegacyDecryptAsync(cipher: Buffer): Promise<string> {
  const withheld = safeStorageWithheldReason()
  if (withheld !== null) {
    throw new Error(`secrets_unavailable: ${withheld}`)
  }
  if (!(await guardedSafeStorage.isAsyncEncryptionAvailable())) {
    throw new Error('secrets_unseal_failed')
  }
  return (await guardedSafeStorage.decryptStringAsync(cipher)).result
}

function loadKey(keyFilePath: string): KeyState {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const existing = readStoredRecord(keyFilePath)
    if (existing.kind === 'record') {
      if (existing.stored.backend !== 'host-file') {
        return {
          kind: 'unavailable',
          reason: `its key record ${keyFilePath} is not a host-file key`
        }
      }
      const master = decodeMasterKey(existing.stored.key)
      if (!master) {
        return { kind: 'unavailable', reason: `its key record ${keyFilePath} has an invalid key` }
      }
      const key = deriveOrcadSealingKey(master, '')
      if (orcadSealingKeyCheck(key) !== existing.stored.check) {
        return {
          kind: 'unavailable',
          reason: `its key record ${keyFilePath} failed its integrity check`
        }
      }
      try {
        hardenExistingSecureFile(keyFilePath)
      } catch {
        return {
          kind: 'unavailable',
          reason: `its key record ${keyFilePath} could not be restricted`
        }
      }
      return { kind: 'ready', key }
    }
    if (existing.kind === 'unreadable') {
      return { kind: 'unavailable', reason: existing.reason }
    }
    const master = randomBytes(ORCAD_MASTER_KEY_BYTES)
    const record = {
      version: 1 as const,
      backend: 'host-file' as const,
      key: master.toString('base64'),
      hostBound: false,
      check: orcadSealingKeyCheck(deriveOrcadSealingKey(master, ''))
    }
    const published = publishRecordExclusively(keyFilePath, record)
    if (published !== 'published' && published !== 'exists') {
      return { kind: 'unavailable', reason: published }
    }
  }
  return { kind: 'unavailable', reason: `its key record ${keyFilePath} could not be read` }
}

/** Personal builds keep their own owner-only key file so updates no longer depend on the login keychain ACL. */
export class PersonalFileSecretStore implements SecretStore {
  readonly keyFilePath: string
  private readonly legacyDecrypt: (cipher: Buffer) => string
  private readonly legacyDecryptAsync: (cipher: Buffer) => Promise<string>
  private keyState: KeyState | null = null

  constructor(options: PersonalFileSecretStoreOptions = {}) {
    this.keyFilePath =
      options.keyFilePath ?? join(homedir(), '.orca', PERSONAL_SECRET_KEY_FILE_NAME)
    this.legacyDecrypt = options.legacyDecrypt ?? defaultLegacyDecrypt
    this.legacyDecryptAsync = options.legacyDecryptAsync ?? defaultLegacyDecryptAsync
  }

  private state(): KeyState {
    return (this.keyState ??= loadKey(this.keyFilePath))
  }

  private readyKey(): Buffer {
    const state = this.state()
    if (state.kind === 'ready') {
      return state.key
    }
    throw new Error(`secrets_unavailable: ${state.reason}`)
  }

  isEncryptionAvailable(_format?: SecretStoreFormat): boolean {
    // Fail closed instead of letting callers fall back to plaintext when the key file is broken.
    return true
  }

  encryptString(plainText: string): Buffer {
    return sealOrcadSecret(this.readyKey(), plainText)
  }

  async encryptStringAsync(plainText: string): Promise<Buffer> {
    return this.encryptString(plainText)
  }

  decryptString(cipher: Buffer): string {
    if (isOrcadSecretCiphertext(cipher)) {
      return openOrcadSecret(this.readyKey(), cipher)
    }
    if (classifyUnenvelopedCredential(cipher) === 'plaintext') {
      throw new Error('secrets_unseal_failed')
    }
    return this.legacyDecrypt(cipher)
  }

  async decryptStringAsync(cipher: Buffer): Promise<string> {
    if (isOrcadSecretCiphertext(cipher)) {
      return openOrcadSecret(this.readyKey(), cipher)
    }
    if (classifyUnenvelopedCredential(cipher) === 'plaintext') {
      throw new Error('secrets_unseal_failed')
    }
    return this.legacyDecryptAsync(cipher)
  }

  describeProtectionGap(): string | null {
    const state = this.state()
    return state.kind === 'ready' ? null : state.reason
  }

  describeSealing(): SecretSealing {
    const state = this.state()
    if (state.kind !== 'ready') {
      return { kind: 'none', reason: state.reason }
    }
    return {
      kind: 'file-key',
      warning:
        `This personal build seals credentials with an owner-only key file at ${this.keyFilePath}. ` +
        'Anyone who can read this account’s files or a backup of them can unseal them.'
    }
  }

  mockKeychain(): boolean {
    return false
  }
}
