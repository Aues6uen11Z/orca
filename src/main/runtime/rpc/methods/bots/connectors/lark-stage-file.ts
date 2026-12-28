import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sessionCallerOf } from '../../../../orchestration/addressing/orchestration-caller-identity'
import { chatPaneKey } from '../../../../../external-conversations/external-conversation-chat'
import { sameSession } from '../../../../../bots/turns/bot-turn-for'
import { getStructuredAgentSessionHost } from '../../../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { sendLocalFiles } from '../../../../../local-connectors/outbound-files'
import type { RpcContext } from '../../../core'

export async function stageLarkGeneratedFile(
  input: { sessionId: string; name: string; base64: string },
  context: RpcContext
): Promise<{ staged: boolean }> {
  const { sessionId, name, base64 } = input
  const caller = sessionCallerOf(context.orchestrationCaller)?.sessionId
  if (!caller || !sameSession(caller, sessionId)) {
    throw new Error('Only the active Feishu conversation can stage a file')
  }
  const paneKey = chatPaneKey(sessionId)
  const target = context.runtime.getExternalConversationSeam()?.replyTarget(paneKey)
  if (target?.key.source !== 'lark' || target.bot?.kind !== 'bot') {
    throw new Error('This session is not a linked Feishu bot conversation')
  }
  const turnId = target.turnId
  if (turnId === null) {
    throw new Error('The Feishu turn is no longer active')
  }
  const dir = await mkdtemp(join(tmpdir(), 'orca-lark-file-'))
  const path = join(dir, name)
  try {
    await writeFile(path, Buffer.from(base64, 'base64'))
    const journal = getStructuredAgentSessionHost()?.deps.store.connectorReplies()
    const replyId = `file:${createHash('sha256').update(name).digest('hex').slice(0, 32)}`
    await sendLocalFiles({
      runtime: context.runtime,
      journal,
      paneKey,
      replyId,
      target: { ...target, turnId },
      files: [{ path, name }]
    })
    return { staged: true }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}
