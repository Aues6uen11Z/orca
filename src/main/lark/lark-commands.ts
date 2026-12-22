import { randomUUID } from 'node:crypto'
import type { AgentSessionOptionsResult } from '../../shared/agent-session/options/protocol/agent-session-options-result'
import {
  createStructuredAgentSessionOperationId,
  structuredAgentSessionPayloadFingerprint
} from '../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { findLink, removeLink } from '../external-conversations/external-conversation-links'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { runtimeBotChats } from '../bots/bot-chat-session'
import { mintAgentSessionOperationId } from '../runtime/orchestration/mailbox/structured-pointer/structured-pointer-operation-id'

import { larkHelp, loadSummary, readLarkCommand } from './lark-command-help'
import { grantLark } from './lark-grant'
import type { LarkCommandDeps, LarkCommandInput } from './lark-command-types'
export { larkHelp, readLarkCommand } from './lark-command-help'
export type { LarkCommandDeps, LarkCommandInput } from './lark-command-types'

async function runningTurn(
  host: NonNullable<ReturnType<typeof getStructuredAgentSessionHost>>,
  sessionId: string
): Promise<boolean> {
  const fence = host.deps.store.getConversation(sessionId)?.currentFence
  const reads = (await host.conversation(sessionId)).journal.reads
  return (await reads.statusState(fence)).summary.status === 'working'
}

export class LarkCommands {
  constructor(private readonly deps: LarkCommandDeps) {}

  async handle(input: LarkCommandInput): Promise<boolean> {
    const command = input.event.msgType === 'text' ? readLarkCommand(input.text) : null
    if (!command) {
      return false
    }
    const { app, event } = input
    const owner = Boolean(app.ownerOpenId && event.senderOpenId === app.ownerOpenId)
    const denied =
      !owner &&
      (command.name === 'grant' ||
        command.name === 'revoke' ||
        (input.isGroup &&
          (command.name === 'stop' ||
            command.name === 'new' ||
            (command.name === 'model' && Boolean(command.argument)))))
    let reply: string | null
    if (denied) {
      reply = '只有机器人的所有者可以管理群会话或授权。'
    } else if (command.name === 'help') {
      reply = larkHelp(owner, input.isGroup)
    } else if (command.name === 'grant' || command.name === 'revoke') {
      reply = await grantLark(this.deps, input, command.argument, command.name === 'revoke')
    } else {
      reply = await this.execute(input, command.name, command.argument)
    }
    if (reply !== null) {
      await this.reply(input, reply)
    }
    return true
  }

  private async reply(input: LarkCommandInput, text: string): Promise<void> {
    const client = this.deps.getClient(input.app.appId)
    if (!client) {
      return
    }
    await client
      .replyMessage({
        messageId: input.event.messageId,
        msgType: 'text',
        content: JSON.stringify({ text }),
        replyInThread: Boolean(input.event.threadId)
      })
      .catch(() => undefined)
  }

  private async execute(
    input: LarkCommandInput,
    name: 'model' | 'status' | 'stop' | 'new',
    argument: string
  ): Promise<string | null> {
    try {
      if (name === 'stop') {
        return await this.stop(input)
      }
      if (name === 'new') {
        return await this.newChat(input)
      }
      const sessionId = await this.conversation(input)
      const host = getStructuredAgentSessionHost()
      if (!sessionId || !host) {
        return '这个话题还没有开始过对话，先发一条消息再使用命令。'
      }
      const options = await host.readOptions(sessionId, { readsWithoutModel: false })
      return name === 'model'
        ? await this.model(input, sessionId, options, argument)
        : await this.status(sessionId, options)
    } catch (error) {
      return `命令执行失败：${error instanceof Error ? error.message : String(error)}`
    }
  }

  private async conversation(input: LarkCommandInput): Promise<string | null> {
    const { app, bot, event, externalId, isGroup } = input
    if (!externalId) {
      return null
    }
    const linked = findLink(this.deps.runtime.requireStore(), {
      source: 'lark',
      externalId
    })
    if (linked) {
      return linked.link.sessionId
    }
    if (!isGroup && app.ownerOpenId && event.senderOpenId === app.ownerOpenId) {
      return runtimeBotChats(this.deps.runtime).ensure(bot.id, 'owner')
    }
    return null
  }

  private async stop(input: LarkCommandInput): Promise<string | null> {
    const sessionId = await this.conversation(input)
    const host = getStructuredAgentSessionHost()
    if (!sessionId || !host) {
      return '这个对话还没有开始过，没有可以停止的任务。'
    }
    if (!(await runningTurn(host, sessionId))) {
      return '当前没有正在进行的任务。'
    }
    await host.cancel(
      { callerKey: `lark:${input.app.appId}` },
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
    return null
  }

  private async newChat(input: LarkCommandInput): Promise<string> {
    const { app, bot, event, externalId, isGroup } = input
    const ownerDm = !isGroup && app.ownerOpenId === event.senderOpenId
    await this.stop(input)
    if (ownerDm) {
      await runtimeBotChats(this.deps.runtime).reset(bot.id, 'owner')
    }
    const linked = externalId
      ? removeLink(this.deps.runtime.requireStore(), { source: 'lark', externalId })
      : null
    if (ownerDm) {
      return '已开始新的对话，之前的对话保留在历史记录中。'
    }
    return linked
      ? '这个话题已开始新的对话，下一条消息会开启新的对话。'
      : '这个话题还没有开始过对话。'
  }

  private async model(
    input: LarkCommandInput,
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
      { callerKey: `lark:${input.app.appId}` },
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

  private async status(sessionId: string, options: AgentSessionOptionsResult): Promise<string> {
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
    return [
      `模型：${label}`,
      `状态：${running ? '处理中' : summary?.status === 'attention' ? '等待你的操作' : '空闲'}`,
      `上下文：${context}`
    ].join('\n')
  }
}
