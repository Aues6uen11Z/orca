import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { findLink, removeLink } from '../external-conversations/external-conversation-links'
import {
  createStructuredAgentSessionOperationId,
  structuredAgentSessionPayloadFingerprint
} from '../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import type { AgentSessionOptionsResult } from '../../shared/agent-session/options/protocol/agent-session-options-result'
import type { FeishuMessage } from './feishu-message'
import { runtimeBotChats } from '../bots/bot-chat-session'
import { mintAgentSessionOperationId } from '../runtime/orchestration/mailbox/structured-pointer/structured-pointer-operation-id'
import { dmKey, type Binding } from './feishu-binding'
import type { FeishuStore } from './feishu-store-ops'
import { cardData } from './feishu-card-data'
import { feishuMarkdown, replyFeishu } from './feishu-replies'
import { grantFeishu } from './feishu-grant'
import { feishuHelp } from './feishu-help'
import type { FeishuTransport } from './feishu-transport'

const COMMAND = /^\/(help|model|status|stop|new|lark-login|grant|revoke)(?:\s+([\s\S]*))?$/i

type CommandName = 'help' | 'model' | 'status' | 'stop' | 'new' | 'lark-login' | 'grant' | 'revoke'
const COMMAND_NAMES: readonly CommandName[] = [
  'help',
  'model',
  'status',
  'stop',
  'new',
  'lark-login',
  'grant',
  'revoke'
]
const QUEUED = /^Queued \(position (\d+)\)$/i
const LOAD = /Model load: (\d+)%/
const QUOTA = /(Daily|Weekly) quota: \d+% left \((\d+)% used\)/g

/** The provider's load line as the TUI shows it: used percentages only, in one bracket. */
function loadSummary(description: string | undefined): string {
  if (!description) {
    return ''
  }
  const load = LOAD.exec(description)
  const parts = [
    ...(load ? [`Model load: ${load[1]}%`] : []),
    ...[...description.matchAll(QUOTA)].map((match) => `${match[1]} quota: ${match[2]}%`)
  ]
  return parts.length ? `（${parts.join('. ')}）` : ''
}

export function readFeishuCommand(text: string): { name: CommandName; argument: string } | null {
  const match = COMMAND.exec(text.trim())
  if (!match) {
    return null
  }
  const name = COMMAND_NAMES.find((candidate) => candidate === match[1]!.toLowerCase())
  return name ? { name, argument: (match[2] ?? '').trim() } : null
}

/** Whether the conversation has a turn in flight. A Feishu conversation publishes no status
 *  feed, so this reads the status the chat's own journal projects. */
async function runningTurn(
  host: NonNullable<ReturnType<typeof getStructuredAgentSessionHost>>,
  sessionId: string
): Promise<boolean> {
  const fence = host.deps.store.getConversation(sessionId)?.currentFence
  const reads = (await host.conversation(sessionId)).journal.reads
  return (await reads.statusState(fence)).summary.status === 'working'
}

/** Owner-facing slash commands answered in place; the message never reaches the agent. */
export class FeishuCommands {
  constructor(
    private readonly runtime: OrcaRuntimeService,
    private readonly store: FeishuStore,
    private readonly api: () => Promise<Pick<FeishuTransport, 'reply' | 'request'>>,
    private readonly larkCliAuthorize: () => boolean = () => false
  ) {}

  async handle(b: Binding, m: FeishuMessage, external: string, chat: string): Promise<boolean> {
    const command = m.message_type === 'text' ? readFeishuCommand(m.content) : null
    if (!command) {
      return false
    }
    if (!(await this.store.claimCommand(b.account, m.message_id, m.event_id))) {
      return true
    }
    const denied =
      m.sender_id !== b.owner &&
      (command.name === 'grant' ||
        command.name === 'revoke' ||
        command.name === 'lark-login' ||
        (m.chat_type === 'group' &&
          (command.name === 'stop' ||
            command.name === 'new' ||
            (command.name === 'model' && Boolean(command.argument)))))
    const reply = denied
      ? '只有机器人的所有者可以管理群会话或授权。'
      : command.name === 'help'
        ? feishuHelp(m.sender_id === b.owner, m.chat_type === 'group')
        : command.name === 'grant' || command.name === 'revoke'
          ? await grantFeishu(
              this.runtime,
              this.api,
              b,
              m,
              command.argument,
              command.name === 'revoke'
            )
          : await this.execute(b, external, command.name, command.argument)
    // A command that returns nothing has said what it has to say another way.
    if (reply !== null) {
      await replyFeishu(
        await this.api(),
        b.account,
        m.message_id,
        chat,
        { ...feishuMarkdown(reply), inThread: m.chat_type === 'group' && Boolean(m.thread_id) },
        `command:${m.message_id}`
      )
    }
    return true
  }

  private async execute(
    b: Binding,
    external: string,
    name: CommandName,
    argument: string
  ): Promise<string | null> {
    try {
      if (name === 'stop') {
        return await this.stop(b, external)
      }
      if (name === 'new') {
        return await this.newChat(b, external)
      }
      if (name === 'lark-login') {
        return this.larkCliAuthorize()
          ? '已私聊你 lark-cli 的授权链接，打开它完成授权（10 分钟内有效）。'
          : '这台主机没有为这个机器人配置 lark-cli 身份：请安装 lark-cli 后重新连接飞书。'
      }
      const linked = findLink(this.runtime.requireStore(), {
        source: 'feishu-local',
        externalId: external
      })
      const host = getStructuredAgentSessionHost()
      if (!linked || !host) {
        return '这个话题还没有开始过对话，先发一条消息再使用命令。'
      }
      const sessionId = linked.link.sessionId
      const options = await host.readOptions(sessionId, { readsWithoutModel: false })
      return name === 'model'
        ? await this.model(b, sessionId, options, argument)
        : await this.status(b, external, sessionId, options)
    } catch (error) {
      return `命令执行失败：${error instanceof Error ? error.message : String(error)}`
    }
  }

  /** The conversation a Feishu message belongs to, as its delivery routes it: the chat the place
   *  is linked to, else the bot's Chat for a DM. A DM stays linked to its first chat, so the bot's
   *  Chat alone can name another conversation than the one the DM is having. */
  private async conversation(b: Binding, external: string): Promise<string | null> {
    const linked = findLink(this.runtime.requireStore(), {
      source: 'feishu-local',
      externalId: external
    })
    if (linked) {
      return linked.link.sessionId
    }
    if (external === dmKey(b).externalId) {
      return runtimeBotChats(this.runtime).ensure(b.bot, 'owner')
    }
    return null
  }

  /** Ends the conversation's running turn; a turn already finished is left as it is. Returns
   *  null once the stop is admitted, since the turn's card reports it. */
  private async stop(b: Binding, external: string): Promise<string | null> {
    const sessionId = await this.conversation(b, external)
    const host = getStructuredAgentSessionHost()
    if (!sessionId || !host) {
      return '这个对话还没有开始过，没有可以停止的任务。'
    }
    if (!(await runningTurn(host, sessionId))) {
      return '当前没有正在进行的任务。'
    }
    await host.cancel(
      { callerKey: `feishu-local:${b.account}` },
      {
        envelope: {
          sessionId,
          clientOperationId: mintAgentSessionOperationId(Date.now()),
          expectedRuntimeFence: host.deps.store.getConversation(sessionId)?.currentFence ?? 0,
          payloadFingerprint: structuredAgentSessionPayloadFingerprint({
            method: 'agentSession.cancel',
            sessionId,
            fields: {}
          })
        }
      }
    )
    // The turn's own card says that it stopped; a second message would only repeat it.
    return null
  }

  /** A DM starts the bot's new Chat; a group topic's next message opens a new conversation. */
  private async newChat(b: Binding, external: string): Promise<string> {
    if (external === dmKey(b).externalId) {
      await this.stop(b, external)
      await runtimeBotChats(this.runtime).reset(b.bot, 'owner')
      // The DM stays linked to the chat it first wrote to; dropped, its next message opens the new Chat.
      removeLink(this.runtime.requireStore(), {
        source: 'feishu-local',
        externalId: external
      })
      return '已开始新的对话，之前的对话保留在历史记录中。'
    }
    await this.stop(b, external)
    const linked = removeLink(this.runtime.requireStore(), {
      source: 'feishu-local',
      externalId: external
    })
    return linked
      ? '这个话题已开始新的对话，下一条消息会开启新的对话。'
      : '这个话题还没有开始过对话。'
  }

  private async model(
    b: Binding,
    sessionId: string,
    options: AgentSessionOptionsResult,
    argument: string
  ): Promise<string> {
    const host = getStructuredAgentSessionHost()!
    const models = options.models.filter((model) => model.id !== '')
    const current = options.current.model
    const label = (id: string | undefined) =>
      models.find((model) => model.id === id)?.label ?? id ?? '未报告'
    if (!argument) {
      const lines = models.map(
        (model, index) =>
          `${index + 1}. ${model.label}${model.id === current ? '（当前）' : ''}${
            loadSummary(model.description) ? `\n    ${loadSummary(model.description)}` : ''
          }`
      )
      return [
        `当前模型：${label(current)}`,
        '',
        '回复 /model <序号或名称> 切换，下一轮对话生效：',
        ...lines
      ].join('\n')
    }
    const pick = /^\d+$/.test(argument)
      ? models[Number(argument) - 1]
      : models.find(
          (model) => model.id === argument || model.label.toLowerCase() === argument.toLowerCase()
        )
    if (!pick) {
      return `没有找到模型「${argument}」。回复 /model 查看可用模型。`
    }
    const fence = host.deps.store.getConversation(sessionId)?.currentFence ?? 0
    const result = await host.setOption(
      { callerKey: `feishu-local:${b.account}` },
      {
        envelope: {
          sessionId,
          clientOperationId: createStructuredAgentSessionOperationId(randomUUID),
          expectedRuntimeFence: fence,
          payloadFingerprint: structuredAgentSessionPayloadFingerprint({
            method: 'agentSession.setOption',
            sessionId,
            fields: { key: 'model', value: pick.id }
          })
        },
        key: 'model',
        value: pick.id
      }
    )
    return result.ok
      ? `已切换到 ${pick.label}，下一轮对话生效。`
      : `切换失败：${result.refusal.code}`
  }

  private async status(
    b: Binding,
    external: string,
    sessionId: string,
    options: AgentSessionOptionsResult
  ): Promise<string> {
    const host = getStructuredAgentSessionHost()!
    const models = options.models
    const current = options.current.model
    const label = models.find((model) => model.id === current)?.label ?? current ?? '未报告'
    const summary = host.readStatusSummary(sessionId)
    const running = Boolean(await runningTurn(host, sessionId))
    const used = options.contextUsage?.current.used
    const window = options.contextUsage?.current.window
    const context = !used
      ? '暂无数据'
      : used.kind === 'report'
        ? `${used.percentage}%（${used.usedTokens} / ${used.windowTokens} tokens）`
        : used.kind === 'estimate'
          ? `约 ${used.usage.inputTokens + used.usage.cacheCreationInputTokens + used.usage.cacheReadInputTokens} tokens${window ? ` / ${window.tokens}` : ''}`
          : '等待下一次回复后更新'
    const traces = await this.latestTrace(b.account, external)
    const queued = traces.findLast((text) => QUEUED.test(text))?.match(QUEUED)?.[1]
    const queue = queued ? `排队中，第 ${queued} 位` : running ? '无' : '—'
    return [
      `模型：${label}`,
      `状态：${running ? '处理中' : summary?.status === 'attention' ? '等待你的操作' : '空闲'}`,
      `上下文：${context}`,
      `排队：${queue}`
    ].join('\n')
  }

  /** The working turn's card keeps the provider's activity lines, including Trae's queue notices. */
  private async latestTrace(account: string, external: string): Promise<string[]> {
    const card = (await this.store.pendingCards(account)).find(
      (candidate) =>
        candidate.external === external &&
        cardData.parse(JSON.parse(candidate.body)).kind === 'response'
    )
    const data = card && cardData.parse(JSON.parse(card.body))
    return data?.kind === 'response' ? (data.response?.trace ?? []) : []
  }
}
