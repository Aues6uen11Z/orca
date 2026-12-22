import type {
  ConnectorActErrorCode,
  ConnectorActionArgs
} from '../../../../../shared/connector-action-contract'
import type { OrcaRuntimeService } from '../../../../runtime/orca-runtime'
import type { RpcContext } from '../../core'
import { LARK_POST_REF } from '../../../../../shared/bots/lark-post'
import { LarkPostFailed, LarkPostRefused } from '../../../../lark/lark-post'
import { LarkApiError } from '../../../../lark/lark-rest-client'
import { ConnectorActError } from '../connector-act-error'

const REFUSALS: Record<LarkPostRefused['reason'], [ConnectorActErrorCode, string]> = {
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
function postRefusal(error: LarkPostRefused | LarkPostFailed, target: string): ConnectorActError {
  if (error instanceof LarkPostFailed) {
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
    throw postRefusal(new LarkPostRefused('invalid_request'), target)
  }
  const host =
    runtime.larkHost ??
    (await runtime.larkHostLifecycle?.startIfConfigured().catch(() => null)) ??
    null
  if (!host) {
    throw postRefusal(new LarkPostRefused('not_connected'), target)
  }
  const posted = await host.postAs(botId, target, text, postId).catch((error: unknown) => {
    if (error instanceof LarkPostRefused || error instanceof LarkPostFailed) {
      throw postRefusal(error, target)
    }
    if (error instanceof LarkApiError) {
      throw new ConnectorActError(
        'connector_refused',
        `Feishu didn't list the bot's groups (code ${error.code ?? 'none'}), so nothing was posted.`
      )
    }
    throw error
  })
  return {
    target: { ref: `${LARK_POST_REF}${posted.place}`, label: posted.label },
    messageId: posted.messageId
  }
}

/** `orca feishu chats`: the bot's own Feishu app and the groups it is in. */
export async function feishuPlacesOf(runtime: OrcaRuntimeService, botId: string) {
  const host =
    runtime.larkHost ??
    (await runtime.larkHostLifecycle?.startIfConfigured().catch(() => null)) ??
    null
  if (!host) {
    throw new ConnectorActError(
      'connector_not_connected',
      "This bot isn't connected to Feishu on this host. Its owner connects it in the bot's Feishu settings."
    )
  }
  return host.placesAs(botId).catch((error: unknown) => {
    if (error instanceof LarkPostRefused) {
      throw postRefusal(error, '')
    }
    if (error instanceof LarkApiError) {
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
  result: Awaited<ReturnType<typeof postToFeishu>> | Awaited<ReturnType<typeof feishuPlacesOf>>
}

/** What this bot's own Feishu app does on this host: post to a group or private chat, or list where it can post. Null for any other action. */
export async function actInFeishu(
  runtime: OrcaRuntimeService,
  botId: string,
  _sessionId: string,
  { verb, ref, args }: { verb: string; ref: string | undefined; args: ConnectorActionArgs },
  _context: RpcContext
): Promise<FeishuAct | null> {
  if (verb === 'post' && ref?.startsWith(LARK_POST_REF)) {
    return {
      ok: true,
      result: await postToFeishu(runtime, botId, ref.slice(LARK_POST_REF.length), args)
    }
  }
  if (verb === 'places' && ref === LARK_POST_REF) {
    return { ok: true, result: await feishuPlacesOf(runtime, botId) }
  }
  return null
}
