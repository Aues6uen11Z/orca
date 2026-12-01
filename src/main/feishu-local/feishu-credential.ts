import { getSecretStore } from '../../shared/secure-storage/secret-store'
export function unsealFeishuCredential(sealed: string | null): string | null {
  try {
    return sealed ? getSecretStore().decryptString(Buffer.from(sealed, 'base64')) : null
  } catch {
    return null
  }
}
export async function sealFeishuCredential(appSecret: string): Promise<string> {
  const store = getSecretStore()
  const sealing = store.describeSealing?.()
  if (!sealing || sealing.kind === 'none' || !store.isEncryptionAvailable()) {
    throw new Error('Protected credential storage is unavailable on this host')
  }
  const encrypted = await (store.encryptStringAsync?.(appSecret) ?? store.encryptString(appSecret))
  return encrypted.toString('base64')
}
