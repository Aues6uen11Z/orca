import type {
  ConnectorActErrorCode,
  ConnectorActionArgs
} from '../../../../../shared/connector-action-contract'
import type { OrcaRuntimeService } from '../../../../runtime/orca-runtime'
import { FEISHU_POST_REF } from '../../../../../shared/bots/feishu-local'
import { FeishuPostFailed, FeishuPostRefused } from '../../../../feishu-local/feishu-post'
import { FeishuApiError } from '../../../../feishu-local/feishu-transport'
import { ConnectorActError } from './connector-act-error'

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
