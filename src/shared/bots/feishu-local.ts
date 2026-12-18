/** State exposed to the bot owner's setup dialog. App credentials stay on the bot's host. */
export type FeishuSetup = { appId: string; appSecret: string }
/** Where `orca feishu post` sends: `feishu:<chat id or group name>`, or `feishu:me` for the owner's private chat. */
export const FEISHU_POST_REF = 'feishu:'
/** What `orca feishu chats` shows: the bot's own Feishu app and the groups it is in. */
export type FeishuPlaces = {
  bot: { name: string; appId: string }
  chats: { chat_id: string; name: string }[]
}
export type FeishuLocalState = {
  status:
    | 'off'
    | 'credentials-required'
    | 'disconnect-failed'
    | 'upload-permission'
    | 'connecting'
    | 'pairing'
    | 'verification-failed'
    | 'listening'
    | 'retrying'
    | 'paused'
    | 'review'
    | 'expired'
  ownerId?: string
  appId?: string
  /** Default model for new conversations opened from Feishu; null follows the bot's own model. */
  defaultModel?: string | null
  pairingText?: string
}
