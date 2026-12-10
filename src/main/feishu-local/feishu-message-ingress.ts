import type { BotMember } from '../../shared/bot-types'
import { feishuAsker } from '../../shared/bots/feishu-members'
import type { FeishuMessage } from './feishu-message'
import type { Binding } from './feishu-binding'
import { FeishuPeopleDirectory, feishuBot } from './feishu-people'
import type { FeishuStore } from './feishu-store-ops'
import type { FeishuTransport } from './feishu-transport'
import { feishuMessageRoute } from './feishu-route-key'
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
    private readonly commands?: FeishuCommands,
    private readonly directory = new FeishuPeopleDirectory()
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
      !feishuAsker(b, this.members(), m.sender_id, {
        chatId: m.chat_id,
        privateChat: m.chat_type === 'p2p'
      })
    ) {
      return
    }
    if (m.sender_type === 'bot' && m.chat_type === 'p2p') {
      return
    }
    if (m.chat_type === 'p2p' && m.sender_id === b.owner && b.chat !== m.chat_id) {
      return
    }
    const route = feishuMessageRoute(b, m)
    const { external } = route
    if (m.chat_type === 'group') {
      await this.displayName()
      if (
        m.sender_id === this.botOpenId ||
        !m.mentions?.some((mention) => mention.id === this.botOpenId || mention.appId === b.app)
      ) {
        return
      }
    }
    // The bot's own mention is not part of what was said, to the agent or to a command.
    const content = this.botOpenId
      ? (m.mentions ?? [])
          .filter((mention) => mention.id === this.botOpenId || mention.appId === b.app)
          .reduce((text, mention) => text.replaceAll(mention.key, ''), m.content)
          .trim() || m.content
      : m.content
    if (this.commands && (await this.commands.handle(b, { ...m, content }, external, m.chat_id))) {
      return
    }
    const api = await this.api()
    const [identified, history] = await Promise.all([
      this.directory.identify(api, m, this.signal),
      feishuThreadContext(api, b, m, this.signal, this.members, this.directory)
    ])
    if (
      !feishuAsker(b, this.members(), m.sender_id, {
        chatId: m.chat_id,
        privateChat: m.chat_type === 'p2p'
      })
    ) {
      return
    }
    await this.store.putRoute(b.account, m.message_id, route)
    await this.store.accept(
      b,
      {
        ...identified,
        content
      },
      history,
      this.members(),
      {
        mentioned: m.mentions?.some(
          (mention) => mention.id === this.botOpenId || mention.appId === b.app
        )
      }
    )
  }
}
