import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const safeStorage = vi.hoisted(() => ({
  isEncryptionAvailable: vi.fn(() => false),
  encryptString: vi.fn(() => {
    throw new Error('keychain must not be used for new personal secrets')
  }),
  decryptString: vi.fn(() => {
    throw new Error('keychain must not be used for new personal secrets')
  })
}))

vi.mock('electron', () => ({
  app: { commandLine: { hasSwitch: () => false } },
  safeStorage
}))

import { _resetSecretStoreForTests, setSecretStore } from '../../shared/secure-storage/secret-store'
import { createDesktopSecretsHost } from './desktop-secrets-host'
import { createDesktopSecretStore } from './desktop-secret-store-selection'
import { PersonalFileSecretStore } from './personal-file-secret-store'

const roots: string[] = []

function tempKeyPath(): string {
  const root = mkdtempSync(join(tmpdir(), 'orca-personal-secret-store-'))
  roots.push(root)
  return join(root, 'personal-secret-store.json')
}

afterEach(() => {
  _resetSecretStoreForTests()
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
  vi.clearAllMocks()
})

describe('PersonalFileSecretStore', () => {
  it('seals with an owner-only key file and reloads without touching the keychain', async () => {
    const keyFilePath = tempKeyPath()
    const legacyDecrypt = vi.fn(() => {
      throw new Error('legacy keychain path must not run for new secrets')
    })
    const store = new PersonalFileSecretStore({ keyFilePath, legacyDecrypt })
    const sealed = store.encryptString('personal-api-key')

    expect(sealed.toString('utf8')).not.toContain('personal-api-key')
    expect(store.decryptString(sealed)).toBe('personal-api-key')
    expect(await store.decryptStringAsync(sealed)).toBe('personal-api-key')
    expect(legacyDecrypt).not.toHaveBeenCalled()
    expect(statSync(keyFilePath).mode & 0o777).toBe(0o600)
    expect(store.describeSealing()).toMatchObject({ kind: 'file-key' })

    const reloaded = new PersonalFileSecretStore({ keyFilePath, legacyDecrypt })
    expect(reloaded.decryptString(sealed)).toBe('personal-api-key')
    expect(reloaded.isEncryptionAvailable()).toBe(true)
    expect(reloaded.describeProtectionGap()).toBeNull()
  })

  it('reads legacy Electron safeStorage ciphertext once but writes only file-key ciphertext', async () => {
    const keyFilePath = tempKeyPath()
    const legacyDecrypt = vi.fn(() => 'legacy-secret')
    const legacyDecryptAsync = vi.fn(async () => 'legacy-secret')
    const store = new PersonalFileSecretStore({
      keyFilePath,
      legacyDecrypt,
      legacyDecryptAsync
    })

    const legacyCiphertext = Buffer.concat([Buffer.from('v10'), Buffer.from([0, 1, 2, 0xff])])
    expect(store.decryptString(legacyCiphertext)).toBe('legacy-secret')
    expect(await store.decryptStringAsync(legacyCiphertext)).toBe('legacy-secret')
    expect(() => store.decryptString(Buffer.from('plaintext-legacy-token'))).toThrow(
      'secrets_unseal_failed'
    )
    expect(legacyDecrypt).toHaveBeenCalledTimes(1)
    expect(legacyDecryptAsync).toHaveBeenCalledTimes(1)

    const sealed = store.encryptString('new-secret')
    expect(store.decryptString(sealed)).toBe('new-secret')
    expect(legacyDecrypt).toHaveBeenCalledTimes(1)
  })

  it('fails closed over an unreadable key record instead of replacing it', () => {
    const keyFilePath = tempKeyPath()
    writeFileSync(keyFilePath, '{"version":1,"backend":"host-file"', 'utf8')
    const store = new PersonalFileSecretStore({
      keyFilePath,
      legacyDecrypt: () => 'legacy'
    })

    expect(store.describeSealing()).toMatchObject({ kind: 'none' })
    expect(() => store.encryptString('new-secret')).toThrow(/secrets_unavailable/)
    expect(readFileSync(keyFilePath, 'utf8')).toBe('{"version":1,"backend":"host-file"')
  })

  it('serves the backend secrets host without touching safeStorage', async () => {
    const store = new PersonalFileSecretStore({
      keyFilePath: tempKeyPath(),
      legacyDecrypt: () => {
        throw new Error('legacy keychain path must not run')
      }
    })
    setSecretStore(store)
    const host = createDesktopSecretsHost()

    await expect(host.status()).resolves.toMatchObject({
      encryptionAvailable: true,
      electronSyncAvailable: true,
      sealing: { kind: 'file-key' },
      mockKeychain: false
    })
    const sealed = await host.seal({ plaintext: 'backend-secret' })
    await expect(host.unseal(sealed)).resolves.toEqual({
      plaintext: 'backend-secret',
      shouldReEncrypt: false
    })
    const sealedSync = await host.seal({ plaintext: 'shared-secret', format: 'electron-sync' })
    await expect(host.unseal({ ...sealedSync, format: 'electron-sync' })).resolves.toEqual({
      plaintext: 'shared-secret',
      shouldReEncrypt: false
    })
    expect(safeStorage.encryptString).not.toHaveBeenCalled()
    expect(safeStorage.decryptString).not.toHaveBeenCalled()
  })
})

it('selects the file key store only for personal build versions', () => {
  expect(createDesktopSecretStore('2.0.0-personal.1797602792965.a952fdb2041d')).toBeInstanceOf(
    PersonalFileSecretStore
  )
  expect(createDesktopSecretStore('1.4.214')).not.toBeInstanceOf(PersonalFileSecretStore)
})
