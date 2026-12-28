import { defineMethod } from '../../../core'
import { requireStructuredSessionHost as requireSessionHost } from '../creation/structured-agent-session-gate'
import { BtwParams } from '#shared/rpc-contract/structured-agent-session/structured-agent-session-btw-params'

/** The chat's agent answers a side question once, without tools and outside the chat's history. */
export const STRUCTURED_AGENT_SESSION_BTW_METHODS = [
  defineMethod({
    name: 'agentSession.btw',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: BtwParams,
    handler: async (params, ctx) =>
      (await requireSessionHost(ctx, params.sessionId).deps.adapter.btw?.({
        sessionId: params.sessionId,
        question: params.question,
        signal: ctx.signal
      })) ?? { refused: 'This agent does not answer side questions.' }
  })
]
