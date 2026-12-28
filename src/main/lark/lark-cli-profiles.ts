import type { Bot } from '#shared/bot-types'
import type { LarkAppCredential } from './lark-credential-store'
import {
  ensureLarkCliProfile,
  larkCliUserAuthorized,
  requestLarkCliUserAuthorization
} from '../../shared/lark/lark-cli-profile'
import type { LarkRestClient } from './lark-rest-client'

export type LarkCliProfilesDeps = {
  getApp: (appId: string) => Promise<LarkAppCredential | null>
  getClient: (appId: string) => LarkRestClient | null
  getBots: () => readonly Bot[]
}

export class LarkCliProfiles {
  private readonly profiles = new Map<string, string | null>()
  private readonly pending = new Set<string>()
  private readonly asking = new Set<string>()
  private readonly autoAttempted = new Set<string>()

  constructor(private readonly deps: LarkCliProfilesDeps) {}

  async provision(appId: string, appSecret: string): Promise<void> {
    const profile = await ensureLarkCliProfile(appId, appSecret).catch(() => null)
    this.profiles.set(appId, profile?.name ?? null)
    if (!profile) {
      return
    }
    this.pending.add(appId)
    if (!this.autoAttempted.has(appId)) {
      this.autoAttempted.add(appId)
      void this.askPending(appId)
    }
  }

  async askPending(appId: string): Promise<void> {
    if (!this.pending.has(appId) || this.asking.has(appId)) {
      return
    }
    const profile = this.profiles.get(appId)
    const app = await this.deps.getApp(appId).catch(() => null)
    if (!profile || !app?.ownerOpenId) {
      return
    }
    this.asking.add(appId)
    try {
      const sent = await this.send(app, profile, false)
      if (sent) {
        this.pending.delete(appId)
      }
    } catch (error) {
      console.warn('[lark] lark-cli authorization:', error)
    } finally {
      this.asking.delete(appId)
    }
  }

  /** Sends the owner a fresh lark-cli authorization link; false when lark-cli or the owner is unavailable. */
  async authorize(appId: string): Promise<boolean> {
    const app = await this.deps.getApp(appId).catch(() => null)
    if (!app?.ownerOpenId) {
      return false
    }
    let profile = this.profiles.get(appId)
    if (!profile) {
      const ensured = await ensureLarkCliProfile(app.appId, app.appSecret).catch(() => null)
      profile = ensured?.name ?? null
      this.profiles.set(appId, profile)
    }
    if (!profile) {
      return false
    }
    return this.send(app, profile, true)
  }

  private async send(app: LarkAppCredential, profile: string, force: boolean): Promise<boolean> {
    const client = this.deps.getClient(app.appId)
    if (!client || !app.ownerOpenId) {
      return false
    }
    const state = await larkCliUserAuthorized(profile)
    if (state === true) {
      if (force) {
        await client
          .sendMessage({
            receiveIdType: 'open_id',
            receiveId: app.ownerOpenId,
            msgType: 'text',
            content: JSON.stringify({ text: 'lark-cli 身份已经获得你的授权，无需重复授权。' })
          })
          .catch(() => undefined)
      }
      return true
    }
    if (state !== false) {
      return false
    }
    const request = await requestLarkCliUserAuthorization(profile)
    if (!request) {
      return false
    }
    const link = `已为这个机器人创建 lark-cli 身份。请打开下面的链接，授权它以你的身份使用飞书（10 分钟内有效）：\n\n${request.url}`
    await client.sendMessage({
      receiveIdType: 'open_id',
      receiveId: app.ownerOpenId,
      msgType: 'text',
      content: JSON.stringify({ text: link })
    })
    console.info('[lark] lark-cli authorization link sent to the owner')
    void request.authorized
      .then(async (authorized) => {
        await this.deps
          .getClient(app.appId)
          ?.sendMessage({
            receiveIdType: 'open_id',
            receiveId: app.ownerOpenId!,
            msgType: 'text',
            content: JSON.stringify({
              text: authorized
                ? 'lark-cli 授权完成。机器人现在可以用 `--as user` 访问你有权限的资源。'
                : 'lark-cli 授权链接已过期，未完成授权。可在 Orca 的 Feishu / Lark 连接卡片中重新发送授权链接。'
            })
          })
          .catch(() => undefined)
      })
      .catch(() => undefined)
    return true
  }

  profileOf(botId: string): string | undefined {
    const bot = this.deps.getBots().find((entry) => entry.id === botId)
    for (const app of bot?.larkApps ?? []) {
      const profile = this.profiles.get(app.appId)
      if (profile) {
        return profile
      }
    }
    return undefined
  }

  forget(appId: string): void {
    this.profiles.delete(appId)
    this.pending.delete(appId)
    this.asking.delete(appId)
    this.autoAttempted.delete(appId)
  }
}
