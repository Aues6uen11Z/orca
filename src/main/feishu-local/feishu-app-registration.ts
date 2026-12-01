import type { AppAddons } from '@larksuiteoapi/node-sdk'
import { encodeMobilePairingQr } from '../runtime/rpc/server/pairing/mobile-pairing-qr'

/** Additive on the platform template; the confirm page drops names unknown to the tenant. */
const ADDONS: AppAddons = {
  scopes: {
    tenant: [
      'im:message',
      'im:message:send_as_bot',
      'im:message:readonly',
      'im:message.p2p_msg:readonly',
      'im:message.group_msg',
      'im:message.group_at_msg:readonly',
      'im:chat:readonly',
      'im:chat.members:read',
      'im:resource',
      'im:message.reactions:write_only',
      'cardkit:card:write'
    ]
  },
  events: { items: { tenant: ['im.message.receive_v1'] } },
  callbacks: { items: ['card.action.trigger'] }
}

export type FeishuAppCredentials = { appId: string; appSecret: string }
export type FeishuAppQr = { url: string; expireIn: number; qrDataUrl: string | null }

/** One pending device flow per bot. The QR resolves first; the credentials only after the user confirms in Feishu. */
export class FeishuAppRegistrations {
  private readonly pending = new Map<string, { abort: AbortController; done: Promise<void> }>()
  constructor(
    private readonly botName: (bot: string) => string,
    private readonly connect: (bot: string, credentials: FeishuAppCredentials) => Promise<void>
  ) {}

  async start(bot: string): Promise<FeishuAppQr> {
    this.cancel(bot)
    const abort = new AbortController()
    const ready = Promise.withResolvers<FeishuAppQr>()
    const done = (async () => {
      const { registerApp } = await import('@larksuiteoapi/node-sdk')
      const result = await registerApp({
        signal: abort.signal,
        source: 'orca',
        appPreset: { name: `Orca · ${this.botName(bot)}`, desc: 'Orca bot connector' },
        addons: ADDONS,
        onQRCodeReady: async (info) => {
          const qr = await encodeMobilePairingQr(info.url)
          ready.resolve({ ...info, qrDataUrl: qr.ok ? qr.qrDataUrl : null })
        }
      })
      if (!result.client_id || !result.client_secret) {
        throw new Error('Feishu did not return app credentials')
      }
      await this.connect(bot, { appId: result.client_id, appSecret: result.client_secret })
    })()
    void done.catch((error: unknown) => ready.reject(error))
    this.pending.set(bot, {
      abort,
      done: done.finally(() => {
        if (this.pending.get(bot)?.abort === abort) {
          this.pending.delete(bot)
        }
      })
    })
    return ready.promise
  }
  async wait(bot: string): Promise<void> {
    await this.pending.get(bot)?.done
  }
  cancel(bot: string): void {
    this.pending.get(bot)?.abort.abort()
  }
  stop(): void {
    for (const pending of this.pending.values()) {
      pending.abort.abort()
    }
  }
}
