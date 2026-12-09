import { feishuConnectionState } from './feishu-connection-state'
import { drainFeishuConnection } from './feishu-connection-delivery'
import { FeishuPeopleDirectory } from './feishu-people'
import { FeishuMessageIngress } from './feishu-message-ingress'
import { FeishuInteractions } from './feishu-interactions'
import { FeishuPairing } from './feishu-pairing'
import { FeishuPostRefused, feishuPlaces, postFeishuMessage } from './feishu-post'
import { FeishuLarkCliBinding } from './feishu-lark-cli'
import { FeishuCommands } from './feishu-commands'
import { setTimeout as delay } from 'node:timers/promises'
import type { FeishuLocalState, FeishuPlaces } from '../../shared/bots/feishu-local'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { runtimeConversationHost } from '../external-conversations/external-conversation-runtime-host'
import type { FeishuMessage } from './feishu-message'
import { FeishuApiError, FeishuUploadPermissionError } from './feishu-transport'
import { openFeishuSdk } from './feishu-sdk'
import type { FeishuTransport } from './feishu-transport'
import type { Binding } from './feishu-binding'
import type { FeishuStore } from './feishu-store-ops'

/** API bodies can carry message content; only the category and code reach the log. */
function describeFeishuFailure(error: unknown): string {
  if (error instanceof FeishuApiError) {
    return `api ${error.operation} code ${error.code ?? 'none'}`
  }
  return error instanceof Error ? error.message : String(error)
}

/** One grant lifetime. Replacing or revoking a grant aborts its pending process and admission. */
export class FeishuConnection {
  private readonly controller = new AbortController()
  private readonly signal = this.controller.signal
  private phase: FeishuLocalState['status'] = 'connecting'
  private pairing?: FeishuPairing
  private work: Promise<void> | undefined
  private transport?: Promise<FeishuTransport>
  private consumer: Promise<void> | undefined
  private release?: () => void
  private retry?: NodeJS.Timeout
  private again = false
  private deliveryRetry: 'retrying' | 'upload-permission' | null = null
  private readonly directory = new FeishuPeopleDirectory()
  readonly larkCli = new FeishuLarkCliBinding(this)
  private readonly ingress: FeishuMessageIngress
  private readonly interactions: FeishuInteractions
  constructor(
    private readonly runtime: OrcaRuntimeService,
    private readonly inbox: FeishuStore,
    private readonly scope: string,
    readonly binding: Binding
  ) {
    const api = async () =>
      (await this.transport) ?? Promise.reject(new Error('Feishu is not connected'))
    this.ingress = new FeishuMessageIngress(
      this.inbox,
      api,
      this.signal,
      () => {
        const bot = this.bot()
        return bot ? bot.members : []
      },
      new FeishuCommands(runtime, inbox, api, () => this.larkCli.requestAuthorization())
    )
    this.interactions = new FeishuInteractions(
      runtime,
      inbox,
      binding,
      api,
      this.signal,
      () => !this.signal.aborted && Boolean(this.bot()),
      () => this.wake()
    )
  }

  private changed(): void {
    this.runtime.notifyBotsChanged({ botIds: [this.binding.bot], kinds: ['settings'] })
  }
  private setPhase(phase: FeishuLocalState['status']): void {
    if (phase !== this.phase) {
      this.phase = phase
      this.changed()
    }
  }
  start(secret: string | null, pair: boolean): void {
    if (!secret) {
      this.setPhase('credentials-required')
      return
    }
    if (!pair && !this.binding.owner) {
      this.setPhase('expired')
      return
    }

    if (pair) {
      this.pairing = new FeishuPairing(() => {
        this.setPhase('expired')
        void this.stop()
      })
    }
    this.watch()
    this.transport = openFeishuSdk(this.binding.app, secret, this.signal)
    void this.larkCli.provision(this.binding.app, secret)
    this.consumer = this.listen(this.transport)
    this.wake()
  }
  watch(): void {
    this.release?.()
    if (!this.signal.aborted && this.binding.owner) {
      this.release = this.runtime
        .getExternalConversationSeam()
        ?.watch(runtimeConversationHost(this.runtime), (event) => {
          this.interactions.event(event)
          if (event.kind === 'turn-ended' && event.conversation.source === 'feishu-local') {
            this.wake()
          }
        })
    }
  }
  state(): Promise<FeishuLocalState> {
    return feishuConnectionState(
      this.binding,
      this.inbox,
      this.phase,
      this.deliveryRetry,
      Boolean(this.bot()),
      this.pairing
    )
  }
  async people(query: string) {
    if (!this.binding.owner || !this.transport) {
      throw new Error('Pair the Feishu connection before looking up members')
    }
    return this.directory.search(await this.transport, query, this.signal)
  }
  /** The bot's Feishu api, once an owner paired this connection. */
  private async posting() {
    const { owner } = this.binding
    if (!owner || !this.transport) {
      throw new FeishuPostRefused('not_connected')
    }
    return { api: await this.transport, owner }
  }
  async post(target: string, text: string, postId: string) {
    const { api, owner } = await this.posting()
    return postFeishuMessage(api, this.binding.account, owner, target, text, postId)
  }
  /** The app this bot is on Feishu, and the groups it is in. */
  places(): Promise<FeishuPlaces> {
    return this.posting().then(({ api }) => feishuPlaces(api, this.binding.app))
  }
  private bot() {
    return (
      this.runtime.bots.enabled() &&
      this.runtime.bots.list().find((b) => b.id === this.binding.bot && !b.paused)
    )
  }
  async stop(): Promise<void> {
    this.controller.abort()
    this.pairing?.close()
    this.pairing = undefined
    this.release?.()
    clearTimeout(this.retry)
    await Promise.allSettled([this.consumer, this.work])
  }
  private async listen(transport: Promise<FeishuTransport>): Promise<void> {
    let backoff = 1000
    while (!this.signal.aborted) {
      try {
        const api = await transport
        this.setPhase('connecting')
        await api.listen(
          () => {
            if (this.signal.aborted) {
              return
            }
            this.setPhase(this.binding.owner ? 'listening' : 'pairing')
            void this.larkCli.ask()
            backoff = 1000
            this.wake()
          },
          () => {
            if (!this.signal.aborted) {
              this.setPhase('retrying')
            }
          },
          (message) => this.receive(message),
          (event) => this.interactions.click(event)
        )
      } catch {
        // A closed listener restarts below; the SDK reconnects transient drops itself.
      }
      if (this.signal.aborted) {
        break
      }
      this.setPhase('retrying')
      await delay(backoff, undefined, { signal: this.signal }).catch(() => {})
      backoff = Math.min(backoff * 2, 30_000)
    }
  }
  private async receive(m: FeishuMessage): Promise<void> {
    if (!this.bot()) {
      return
    }
    const b = this.binding
    if (b.owner) {
      await this.ingress.receive(b, m)
      this.wake()
    } else if (m.message_type === 'text' && this.pairing?.matches(m.content)) {
      await this.confirm(m, this.pairing)
    }
  }
  private async confirm(m: FeishuMessage, challenge: FeishuPairing): Promise<void> {
    if (!this.transport) {
      return
    }
    const result = await challenge.verify(
      await this.transport,
      m,
      () => !this.signal.aborted && !this.binding.owner && Boolean(this.bot()),
      () => this.inbox.pair(this.scope, this.binding, m)
    )
    if (this.signal.aborted) {
      return
    }
    if (result === 'rejected') {
      this.setPhase('verification-failed')
    }
    if (result === 'paired') {
      this.pairing = undefined
      this.binding.owner = m.sender_id
      this.binding.chat = m.chat_id
      this.binding.pairedAt = Number(m.create_time)
      this.setPhase('listening')
      this.watch()
      void this.larkCli.ask()
      this.wake()
    }
  }
  wake(): void {
    if (
      this.signal.aborted ||
      !this.transport ||
      !this.binding.owner ||
      !this.bot() ||
      this.retry
    ) {
      return
    }
    if (this.work) {
      this.again = true
      return
    }
    this.work = this.transport
      .then((api) => this.drain(api))
      .then(async () => {
        if (await this.inbox.deliveryRetrying(this.binding.account)) {
          this.deliveryRetry = 'retrying'
          this.retryWork()
          this.changed()
        }
        if (this.deliveryRetry && !this.retry) {
          this.deliveryRetry = null
          this.changed()
        }
      })
      .catch((error: unknown) => {
        const reason =
          error instanceof FeishuUploadPermissionError ? 'upload-permission' : 'retrying'
        if (reason !== this.deliveryRetry) {
          this.deliveryRetry = reason
          this.changed()
        }
        console.warn('[feishu] delivery retrying', describeFeishuFailure(error))
        this.retryWork()
      })
      .finally(() => {
        this.work = undefined
        if (this.again) {
          this.again = false
          this.wake()
        }
      })
  }
  private retryWork(): void {
    if (this.signal.aborted || this.retry) {
      return
    }
    this.retry = setTimeout(() => {
      this.retry = undefined
      this.wake()
    }, 15_000).unref()
  }
  private drain(api: FeishuTransport): Promise<void> {
    return drainFeishuConnection(
      {
        runtime: this.runtime,
        inbox: this.inbox,
        binding: this.binding,
        signal: this.signal,
        bot: () => this.bot(),
        retryWork: () => this.retryWork(),
        changed: () => this.changed(),
        ingress: this.ingress,
        interactions: this.interactions
      },
      api
    )
  }
}
