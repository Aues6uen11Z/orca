import { randomUUID } from 'node:crypto'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { findLink } from '../external-conversations/external-conversation-links'
import {
  createStructuredAgentSessionOperationId,
  structuredAgentSessionPayloadFingerprint
} from '../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import type { AgentSessionOptionsResult } from '../../shared/agent-session/options/protocol/agent-session-options-result'
import type { FeishuMessage } from './feishu-message'
import type { Binding } from './feishu-binding'
import type { FeishuStore } from './feishu-store-ops'
import { cardData } from './feishu-card-data'
import { replyFeishu } from './feishu-replies'
import type { FeishuTransport } from './feishu-transport'

const COMMAND = /^\/(model|status)(?:\s+([\s\S]*))?$/i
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

export function readFeishuCommand(
  text: string
): { name: 'model' | 'status'; argument: string } | null {
  const match = COMMAND.exec(text.trim())
  if (!match) {
    return null
  }
  return {
    name: match[1]!.toLowerCase() === 'model' ? 'model' : 'status',
    argument: (match[2] ?? '').trim()
  }
}

/** Owner-facing slash commands answered in place; the message never reaches the agent. */
export class FeishuCommands {
  constructor(
    private readonly runtime: OrcaRuntimeService,
    private readonly store: FeishuStore,
    private readonly api: () => Promise<Pick<FeishuTransport, 'reply'>>
  ) {}

  async handle(b: Binding, m: FeishuMessage, external: string, chat: string): Promise<boolean> {
    const command = m.message_type === 'text' ? readFeishuCommand(m.content) : null
    if (!command) {
      return false
    }
    const reply = await this.execute(b, external, command.name, command.argument)
    await replyFeishu(
      await this.api(),
      b.account,
      m.message_id,
      chat,
      { type: 'post', content: { zh_cn: { title: '', content: [[{ tag: 'md', text: reply }]] } } },
      `command:${m.message_id}`
    )
    return true
  }

  private async execute(
    b: Binding,
    external: string,
    name: 'model' | 'status',
    argument: string
  ): Promise<string> {
    const linked = findLink(this.runtime.requireStore(), {
      source: 'feishu-local',
      externalId: external
    })
    const host = getStructuredAgentSessionHost()
    if (!linked || !host) {
      return '这个话题还没有开始过对话，先发一条消息再使用命令。'
    }
    const sessionId = linked.link.sessionId
    try {
      const options = await host.readOptions(sessionId, { readsWithoutModel: false })
      return name === 'model'
        ? await this.model(b, sessionId, options, argument)
        : await this.status(b, external, sessionId, options)
    } catch (error) {
      return `命令执行失败：${error instanceof Error ? error.message : String(error)}`
    }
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
    const running = summary?.status === 'working'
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
