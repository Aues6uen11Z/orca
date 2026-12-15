import type {
  ConnectorActErrorCode,
  ConnectorActionArgs
} from '../../../../../shared/connector-action-contract'
import type { OrcaRuntimeService } from '../../../../runtime/orca-runtime'
import type { RpcContext } from '../../core'
import { chatPaneKey } from '../../../../external-conversations/external-conversation-chat'
import { replyToFeishu } from './connector-reply-feishu'
import { FEISHU_POST_REF } from '../../../../../shared/bots/feishu-local'
import { FeishuPostFailed, FeishuPostRefused } from '../../../../feishu-local/feishu-post'
import { FeishuApiError } from '../../../../feishu-local/feishu-transport'
import { ConnectorActError } from '../connector-act-error'

const REFUSALS: Record<FeishuPostRefused['reason'], [ConnectorActErrorCode, string]> = {
  invalid_request: [
    'connector_invalid_request',
    '`orca feishu post` takes a target and text: orca feishu post <group|me|ou_…> (<text> | --text-file <path|->).'
  ],
  not_connected: [
    'connector_not_connected',
    "This bot isn't connected to Feishu on this host. Its owner connects it in the bot's Feishu settings."
  ],
  not_in_group: [
    'connector_refused',
    'The bot posts to a Feishu group it is in, or privately to its owner as `me`. Add the bot to that group, or name one it is in by its chat id (oc_…) or name.'
  ],
  ambiguous: [
    'connector_refused',
    'More than one group the bot is in has this name. Pass its chat id (oc_…).'
  ]
}

/** `orca feishu post` in words the bot can act on; a send Feishu never confirmed may have gone. */
function postRefusal(
  error: FeishuPostRefused | FeishuPostFailed,
  target: string
): ConnectorActError {
  if (error instanceof FeishuPostFailed) {
    // 2200 is Feishu's own "internal error", which can follow a message that went out.
    const unknown = error.code === null || error.code === 2200
    const direct = target === 'me' || target.startsWith('ou_')
    return new ConnectorActError(
      unknown ? 'connector_post_unknown' : 'connector_refused',
      unknown
        ? `Feishu didn't confirm the post to ${target}, so it may have gone. Read it before trying again.`
        : `Feishu refused the post to ${target} (code ${error.code}).${
            direct
              ? ' A private message needs the person to be in the app’s availability range.'
              : ''
          }`
    )
  }
  const [code, message] = REFUSALS[error.reason]
  return new ConnectorActError(code, message)
}

/** A new message from its own Feishu app on this host: in a group the bot is in, or in a private chat. */
export async function postToFeishu(
  runtime: OrcaRuntimeService,
  botId: string,
  target: string,
  args: ConnectorActionArgs
) {
  const { text, postId } = args
  if (
    !text ||
    !postId ||
    !target.trim() ||
    Object.keys(args).some((key) => !['text', 'postId'].includes(key))
  ) {
    throw postRefusal(new FeishuPostRefused('invalid_request'), target)
  }
  const host = runtime.feishuLocal
  if (!host) {
    throw postRefusal(new FeishuPostRefused('not_connected'), target)
  }
  const posted = await host
    .actAs(botId, (c) => c.post(target, text, postId))
    .catch((error: unknown) => {
      if (error instanceof FeishuPostRefused || error instanceof FeishuPostFailed) {
        throw postRefusal(error, target)
      }
      if (error instanceof FeishuApiError) {
        throw new ConnectorActError(
          'connector_refused',
          `Feishu didn't list the bot's groups (code ${error.code ?? 'none'}), so nothing was posted.`
        )
      }
      throw error
    })
  return {
    target: { ref: `${FEISHU_POST_REF}${posted.place}`, label: posted.label },
    messageId: posted.messageId
  }
}

/** `orca feishu chats`: the bot's own Feishu app and the groups it is in. */
export async function feishuPlacesOf(runtime: OrcaRuntimeService, botId: string) {
  const host = runtime.feishuLocal
  if (!host) {
    throw new ConnectorActError(
      'connector_not_connected',
      "This bot isn't connected to Feishu on this host. Its owner connects it in the bot's Feishu settings."
    )
  }
  return host
    .actAs(botId, (c) => c.places())
    .catch((error: unknown) => {
      if (error instanceof FeishuPostRefused) {
        throw postRefusal(error, '')
      }
      if (error instanceof FeishuApiError) {
        throw new ConnectorActError(
          'connector_refused',
          `Feishu didn't answer for the bot's groups (code ${error.code ?? 'none'}). Try again in a moment.`
        )
      }
      throw error
    })
}

type FeishuAct = {
  ok: true
  result:
    | Awaited<ReturnType<typeof replyToFeishu>>
    | Awaited<ReturnType<typeof postToFeishu>>
    | Awaited<ReturnType<typeof feishuPlacesOf>>
}

/** What this bot's own Feishu app does on this host: answer with choices in the chat that woke the
 *  run, post to a group or private chat, or list where it can post. Null for any other action. */
export async function actInFeishu(
  runtime: OrcaRuntimeService,
  botId: string,
  sessionId: string,
  { verb, ref, args }: { verb: string; ref: string | undefined; args: ConnectorActionArgs },
  context: RpcContext
): Promise<FeishuAct | null> {
  const localTarget =
    verb === 'reply'
      ? runtime.getExternalConversationSeam()?.replyTarget(chatPaneKey(sessionId))
      : null
  if (verb === 'reply' && localTarget?.key.source === 'feishu-local') {
    if (
      !args.text ||
      !args.postId ||
      !args.choices?.length ||
      Object.keys(args).some((key) => !['text', 'postId', 'choices'].includes(key))
    ) {
      throw new ConnectorActError(
        'connector_invalid_request',
        'For Feishu files, pipe generated bytes into bot reply --file-stdin <filename>, once per file. This action supports text with choices only.'
      )
    }
    const result = await replyToFeishu(
      { sessionId, replyId: args.postId, text: args.text },
      context,
      localTarget,
      args.choices
    )
    return { ok: true, result }
  }
  if (verb === 'post' && ref?.startsWith(FEISHU_POST_REF)) {
    return {
      ok: true,
      result: await postToFeishu(runtime, botId, ref.slice(FEISHU_POST_REF.length), args)
    }
  }
  if (verb === 'places' && ref === FEISHU_POST_REF) {
    return { ok: true, result: await feishuPlacesOf(runtime, botId) }
  }
  return null
}
