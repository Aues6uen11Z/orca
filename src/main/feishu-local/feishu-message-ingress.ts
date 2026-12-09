import type { BotMember } from '../../shared/bot-types'
import { feishuAsker } from '../../shared/bots/feishu-members'
import type { FeishuMessage } from './feishu-message'
import { dmKey, type Binding } from './feishu-binding'
import { feishuBot } from './feishu-people'
import type { FeishuStore } from './feishu-store-ops'
import type { FeishuTransport } from './feishu-transport'
import { threadKey } from './feishu-route-key'
import { feishuThreadContext } from './feishu-thread-history'
import type { FeishuCommands } from './feishu-commands'

export class FeishuMessageIngress {
  private botOpenId?: string
  private botName?: string
  constructor(
    private readonly store: Pick<FeishuStore, 'messageRoute' | 'laneRoute' | 'putRoute' | 'accept'>,
    private readonly api: () => Promise<Pick<FeishuTransport, 'request'>>,
    private readonly signal: AbortSignal,
    private readonly members: () => readonly BotMember[] = () => [],
    private readonly commands?: FeishuCommands
  ) {}
  async displayName(): Promise<string> {
    if (!this.botName) {
      const { open_id, app_name } = await feishuBot(await this.api())
      this.botOpenId = open_id
      this.botName = app_name
    }
    return this.botName
  }
  async receive(b: Binding, m: FeishuMessage): Promise<void> {
    if (
      !feishuAsker(b, this.members(), m.sender_id, m.chat_type === 'p2p') ||
      m.sender_type === 'bot'
    ) {
      return
    }
    if (m.chat_type === 'p2p' && m.sender_id === b.owner && b.chat !== m.chat_id) {
      return
    }
    const parent = m.root_id || m.reply_to
    const known = parent ? await this.store.messageRoute(b.account, parent) : null
    if (known && known.chat !== m.chat_id) {
      return
    }
    const root = known?.root ?? parent ?? m.message_id
    // The owner's DM is one continuous conversation; group topics and other members keep per-topic lanes.
    const external =
      m.chat_type === 'p2p' && m.sender_id === b.owner
        ? dmKey(b).externalId
        : threadKey(b, m.chat_id, root, m.sender_id).externalId
    const own = await this.store.laneRoute(b.account, external)
    if (m.chat_type === 'group') {
      await this.displayName()
      if (!own && !m.mentions?.some((mention) => mention.id === this.botOpenId)) {
        return
      }
    }
    // The bot's own mention is not part of what was said, to the agent or to a command.
    const content = this.botOpenId
      ? (m.mentions ?? [])
          .filter((mention) => mention.id === this.botOpenId)
          .reduce((text, mention) => text.replaceAll(mention.key, ''), m.content)
          .trim() || m.content
      : m.content
    if (this.commands && (await this.commands.handle(b, { ...m, content }, external, m.chat_id))) {
      return
    }
    const history = !own
      ? await feishuThreadContext(await this.api(), b, m, this.signal, this.members)
      : []
    if (!feishuAsker(b, this.members(), m.sender_id, m.chat_type === 'p2p')) {
      return
    }
    await this.store.putRoute(b.account, m.message_id, {
      external,
      chat: m.chat_id,
      root,
      original: m.message_id,
      group: m.chat_type === 'group'
    })
    await this.store.putRoute(b.account, root, {
      external,
      chat: m.chat_id,
      root,
      original: root,
      group: m.chat_type === 'group'
    })
    await this.store.accept(
      b,
      {
        ...m,
        content
      },
      history,
      this.members(),
      { mentioned: m.mentions?.some((mention) => mention.id === this.botOpenId) }
    )
  }
}
