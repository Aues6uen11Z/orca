/** State exposed to the bot owner's setup dialog. App credentials stay on the bot's host. */
export type FeishuSetup = { appId: string; appSecret: string }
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
  pairingText?: string
}
