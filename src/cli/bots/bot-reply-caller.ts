import { getOptionalStringFlag } from '../arguments/flags'
import type { HandlerContext } from '../dispatch/dispatch'
import { readCallerPaneKey } from '#shared/agent-hook-listener/transport/agent-hook-scrub-safe-env'
import { readInjectedAgentSessionId } from '#shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { throwUnansweredPaneCheck } from '../runtime/claude-background-caller'
import { RuntimeClientError } from '../runtime/connection/types'

export function refuseFlags(flags: HandlerContext['flags']): void {
  const has = (flag: string) =>
    getOptionalStringFlag(flags, flag) !== undefined || (flag === 'text' && flags.has('text-file'))
  const refusal = has('note')
    ? has('file')
      ? 'Send line notes and a file in two replies.'
      : has('text')
        ? null
        : 'Line notes need --text, the review they go with.'
    : !has('text') && !has('react') && !has('file') && !flags.has('card-file')
      ? 'Give --text, --file, --card-file or --react.'
      : null
  if (refusal) {
    throw new RuntimeClientError('invalid_argument', refusal)
  }
}

export type ReplyCaller = { paneKey: string } | { sessionId: string }

export function replyCaller(): ReplyCaller {
  const paneKey = readCallerPaneKey(process.env)
  // A native chat's agent has no pane; its session id names the chat.
  const sessionId = readInjectedAgentSessionId()
  if (paneKey) {
    return { paneKey }
  }
  if (sessionId) {
    return { sessionId }
  }
  throwUnansweredPaneCheck()
  throw new RuntimeClientError(
    'invalid_argument',
    'Run this from an agent a Slack, GitHub or Linear message woke; this is not an Orca agent pane or chat.'
  )
}
