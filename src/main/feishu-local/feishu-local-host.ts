import { sealFeishuCredential, unsealFeishuCredential } from './feishu-credential'
import { feishuReplyAllowed } from './feishu-control-access'
import { access, open } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { FeishuLocalState, FeishuSetup } from '../../shared/bots/feishu-local'
import { dmKey, type Binding } from './feishu-binding'
import { feishuStore, type FeishuStore } from './feishu-store-ops'
import { errnoCodeOrUnknown } from '../../shared/errors/errno-code'
import { FeishuConnection } from './feishu-connection'
import { FeishuPostRefused } from './feishu-post'
import { FeishuAppRegistrations, type FeishuAppQr } from './feishu-app-registration'

export class FeishuLocalHost {
  private readonly inbox: FeishuStore
  private readonly active = new Map<string, FeishuConnection>()
  private readonly opening: Promise<void>
  private stopping = false
  private restoreFailed = false
  private readonly file: string
  private readonly scope: string
  private readonly connecting = new Set<Promise<void>>()
  private readonly failedRemovals = new Set<string>()
  private readonly retiring = new Map<string, Promise<void>>()
  private readonly unwatch: () => void
  private readonly registrations: FeishuAppRegistrations
  constructor(
    private readonly runtime: OrcaRuntimeService,
    root: string,
    profile: string
  ) {
    this.file = join(root, 'feishu-local.sqlite')
    this.scope = relative(root, profile).split(sep).join('/')
    this.inbox = feishuStore(runtime.botsDb, this.file)
    this.registrations = new FeishuAppRegistrations(
      (bot) => runtime.bots.list().find((b) => b.id === bot)?.name ?? 'Bot',
      (bot, credentials) => this.connectBot(bot, credentials)
    )
    this.opening = this.restore().catch(() => {
      this.restoreFailed = true
    })
    this.unwatch = runtime.onBotsWritten(() => {
      for (const [bot, connection] of this.active) {
        if (!runtime.bots.list().some((b) => b.id === bot)) {
          void this.remove(bot).catch(() =>
            console.warn('[feishu] Could not remove the deleted bot’s binding')
          )
        } else {
          connection.wake()
        }
      }
    })
  }
  private async restore(): Promise<void> {
    try {
      await access(this.file)
    } catch (error) {
      if (errnoCodeOrUnknown(error) === 'ENOENT') {
        return
      }
      throw error
    }
    if (this.stopping) {
      return
    }
    for (const b of await this.inbox.bindings(this.scope)) {
      if (this.stopping) {
        return
      }
      const secret = unsealFeishuCredential(await this.inbox.credential(b.account))
      if (this.stopping) {
        return
      }
      if (this.runtime.bots.list().some((bot) => bot.id === b.bot)) {
        this.launch(b, secret, false)
      } else {
        await this.inbox.remove(this.scope, b.bot, b.account)
      }
    }
  }
  private launch(b: Binding, secret: string | null, pair: boolean): void {
    const c = new FeishuConnection(this.runtime, this.inbox, this.scope, b)
    this.active.set(b.bot, c)
    c.start(secret, pair)
  }
  async state(bot: string): Promise<FeishuLocalState> {
    await this.opening
    if (this.restoreFailed) {
      throw new Error('Could not read Feishu bindings')
    }
    if (this.failedRemovals.has(bot)) {
      return { status: 'disconnect-failed' }
    }
    return this.active.get(bot)?.state() ?? { status: 'off' }
  }
  async members(botId: string, query: string, chatId?: string) {
    await this.opening
    const connection = this.active.get(botId)
    if (!connection || this.stopping || this.retiring.has(botId)) {
      throw new Error('Feishu is not connected')
    }
    return connection.people(query, chatId)
  }
  async connect(bot: string, setup: FeishuSetup): Promise<void> {
    const pending = this.connectBot(bot, setup)
    this.connecting.add(pending)
    try {
      await pending
    } finally {
      this.connecting.delete(pending)
    }
  }
  async register(bot: string): Promise<FeishuAppQr> {
    await this.opening
    if (!(await this.available(bot))) {
      throw new Error('The bot is unavailable or already connected')
    }
    return this.registrations.start(bot)
  }
  registerWait(bot: string): Promise<void> {
    return this.registrations.wait(bot)
  }
  registerCancel(bot: string): void {
    this.registrations.cancel(bot)
  }
  private async available(bot: string): Promise<boolean> {
    return (
      !this.restoreFailed &&
      !this.stopping &&
      !this.retiring.has(bot) &&
      !this.active.has(bot) &&
      this.runtime.bots.enabled() &&
      this.runtime.bots.list().some((b) => b.id === bot && !b.paused)
    )
  }
  private async connectBot(bot: string, setup: FeishuSetup): Promise<void> {
    await this.opening
    if (!(await this.available(bot))) {
      throw new Error('The bot is unavailable or already connected')
    }
    const reservation = {
      appId: setup.appId,
      sealedSecret: await sealFeishuCredential(setup.appSecret)
    }
    let binding: Binding
    try {
      await (await open(this.file, 'a', 0o600)).close()
      binding = await this.inbox.add(this.scope, bot, reservation)
    } catch {
      throw new Error('Could not reserve this Feishu app for this bot')
    }
    if (this.stopping || !this.runtime.bots.list().some((b) => b.id === bot && !b.paused)) {
      await this.inbox.remove(this.scope, bot, binding.account)
      throw new Error('The bot is unavailable')
    }
    this.launch(binding, setup.appSecret, true)
    this.runtime.notifyBotsChanged({ botIds: [bot], kinds: ['settings'] })
  }
  async remove(bot: string): Promise<void> {
    await this.opening
    const c = this.active.get(bot)
    if (!c || this.stopping) {
      return
    }
    const pending = this.retiring.get(bot)
    if (pending) {
      return pending
    }
    const removal = c
      .stop()
      .then(async () => {
        await this.inbox.remove(this.scope, bot, c.binding.account)
        this.failedRemovals.delete(bot)
        if (this.active.get(bot) === c) {
          this.active.delete(bot)
        }
        this.runtime.notifyBotsChanged({ botIds: [bot], kinds: ['settings'] })
      })
      .catch((error: unknown) => {
        this.failedRemovals.add(bot)
        this.runtime.notifyBotsChanged({ botIds: [bot], kinds: ['settings'] })
        throw error
      })
      .finally(() => this.retiring.delete(bot))
    this.retiring.set(bot, removal)
    return removal
  }
  async isGroupThread(botId: string, external: string): Promise<boolean> {
    const c = this.active.get(botId)
    return Boolean(c && (await this.inbox.laneRoute(c.binding.account, external))?.group)
  }
  private mayReply(b: Binding, external: string, mid: string): Promise<boolean> {
    return feishuReplyAllowed(this.inbox, this.runtime.bots.list(), b, external, mid)
  }
  async stageFile(
    botId: string,
    externalId: string,
    mid: string,
    name: string,
    bytes: Buffer
  ): Promise<void> {
    const c = this.acting(botId)
    if (
      !c ||
      this.failedRemovals.has(botId) ||
      (dmKey(c.binding).externalId !== externalId &&
        !(await this.inbox.laneRoute(c.binding.account, externalId)))
    ) {
      throw new Error('This Feishu conversation cannot receive files')
    }
    if (!(await this.mayReply(c.binding, externalId, mid))) {
      throw new Error('not_this_bots_conversation')
    }
    await this.inbox.stageFile(c.binding.account, mid, name, bytes)
  }
  /** The bot's live connection, when this host may act for its owner as it. */
  private acting(botId: string) {
    const c = this.active.get(botId)
    const unpaused = this.runtime.bots.list().some((b) => b.id === botId && !b.paused)
    const running = !this.stopping && !this.retiring.has(botId) && this.runtime.bots.enabled()
    return c?.binding.owner && unpaused && running ? c : undefined
  }
  async reply(
    botId: string,
    externalId: string,
    mid: string,
    replyId: string,
    text: string,
    choices?: string[]
  ) {
    const c = this.acting(botId)
    if (
      !c ||
      (dmKey(c.binding).externalId !== externalId &&
        !(await this.inbox.laneRoute(c.binding.account, externalId)))
    ) {
      throw new Error('not_this_bots_conversation')
    }
    if (!(await this.mayReply(c.binding, externalId, mid))) {
      throw new Error('not_this_bots_conversation')
    }
    if (choices?.length) {
      const route = await this.inbox.messageRoute(c.binding.account, mid)
      await this.inbox.putCard(
        c.binding.account,
        `choices:${replyId}`,
        externalId,
        mid,
        route?.chat ?? c.binding.chat!,
        {
          kind: 'choices',
          inline: true,
          text,
          options: choices.map((label, i) => ({ id: String(i), label }))
        }
      )
      c.wake()
      return { status: 'queued' as const }
    }
    const result = await this.inbox.queueReply(c.binding.account, mid, replyId, text)
    c.wake()
    return result
  }
  repliesFilled(): void {
    for (const c of this.active.values()) {
      c.wake()
    }
  }
  /** The lark-cli profile of the bot's own Feishu app on this host; undefined without one. */
  larkCliProfileOf(botId: string): string | undefined {
    return this.active.get(botId)?.larkCli.sessionProfile() ?? undefined
  }
  /** An action as the bot in Feishu, on its live connection; refuses when this host may not act as it. */
  async actAs<T>(botId: string, act: (c: FeishuConnection) => Promise<T>): Promise<T> {
    const c = this.acting(botId)
    if (!c) {
      throw new FeishuPostRefused('not_connected')
    }
    return act(c)
  }
  rewatch(): void {
    if (this.stopping) {
      return
    }
    for (const c of this.active.values()) {
      c.watch()
    }
  }
  async stop(): Promise<void> {
    if (this.stopping) {
      return
    }
    this.stopping = true
    this.unwatch()
    this.registrations.stop()
    await Promise.allSettled(
      [...this.active.values()]
        .map((c) => c.stop())
        .concat([...this.retiring.values()], [...this.connecting], this.opening)
    )
    this.active.clear()
  }
}
