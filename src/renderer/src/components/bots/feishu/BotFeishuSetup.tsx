import React, { useEffect, useRef, useState } from 'react'
import { botTarget } from '@/lib/bot-hosts'
import { openOwnedHttpLink } from '@/lib/browser/navigation/http-link-routing'
import { BotAppBrandLogo } from '../apps/BotAppBrandLogo'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../shared/bot-types'
import type { FeishuLocalState } from '../../../../../shared/bots/feishu-local'
import { feishuCall, useFeishuState } from './feishu-local-client'

type FeishuAppQr = { url: string; expireIn: number; qrDataUrl: string | null }

export function BotFeishuSetup({
  bot,
  onClose
}: {
  bot: Bot
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const state = useFeishuState(bot)
  const [qr, setQr] = useState<FeishuAppQr | null>(null)
  const [manual, setManual] = useState(false)
  const [appId, setAppId] = useState('')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [observedStatus, setObservedStatus] = useState(state?.status)
  const target = botTarget(bot)
  const off = state?.status === 'off'
  // A bots list refresh replaces `bot` while the QR waits; only closing the dialog abandons it.
  const shown = useRef({ bot, qr })
  useEffect(() => {
    shown.current = { bot, qr }
  })
  useEffect(
    () => () => {
      if (shown.current.qr) {
        void feishuCall(shown.current.bot, 'registerCancel', {}).catch(() => {})
      }
    },
    []
  )
  // The app did connect, whatever an earlier try reported.
  if (observedStatus !== state?.status) {
    setObservedStatus(state?.status)
    if (state?.status === 'listening' || state?.status === 'pairing') {
      setError(false)
    }
  }
  // The try in charge: one abandoned for another reports nothing, so its late failure is no error.
  const attempt = useRef(0)
  const abandonQr = (): void => {
    attempt.current += 1
    if (qr) {
      setQr(null)
      void feishuCall(bot, 'registerCancel', { botId: bot.id }).catch(() => {})
    }
  }
  const register = async (): Promise<void> => {
    const mine = ++attempt.current
    setBusy(true)
    setError(false)
    try {
      const code = await feishuCall<FeishuAppQr>(bot, 'register', { botId: bot.id })
      if (mine !== attempt.current) {
        void feishuCall(bot, 'registerCancel', { botId: bot.id }).catch(() => {})
        return
      }
      setQr(code)
      setBusy(false)
      await feishuCall(bot, 'registerWait', { botId: bot.id })
    } catch {
      if (mine === attempt.current) {
        setError(true)
      }
    }
    if (mine === attempt.current) {
      setQr(null)
      setBusy(false)
    }
  }
  const connect = async (): Promise<void> => {
    const mine = attempt.current + 1
    abandonQr()
    setBusy(true)
    setError(false)
    try {
      await feishuCall(bot, 'connect', { botId: bot.id, appId: appId.trim(), appSecret: secret })
      if (mine === attempt.current) {
        setSecret('')
      }
    } catch {
      if (mine === attempt.current) {
        setError(true)
      }
    }
    if (mine === attempt.current) {
      setBusy(false)
    }
  }
  const disconnect = async (): Promise<void> => {
    attempt.current += 1
    setBusy(true)
    setError(false)
    try {
      await feishuCall(bot, 'remove', { botId: bot.id })
    } catch {
      setError(true)
    }
    setBusy(false)
  }
  const status = (s: FeishuLocalState['status']): string => {
    switch (s) {
      case 'upload-permission':
        return t(
          'bots.feishu.uploadPermission',
          'Enable IM file upload under App identity (tenant), then publish the permission. A user-only grant cannot authorize bot uploads.'
        )
      case 'disconnect-failed':
        return t(
          'bots.feishu.disconnectFailed',
          'The listener has stopped. Disconnect again to release this app.'
        )
      case 'credentials-required':
        return t(
          'bots.feishu.credentialsRequired',
          'The host could not open the stored app secret. Disconnect and connect the app again.'
        )
      case 'off':
        return t(
          'bots.feishu.scan',
          'Scan with Feishu to create an app for this bot, or pick an existing app on the same page.'
        )
      case 'connecting':
        return t('bots.feishu.connecting', 'Starting the Feishu listener…')
      case 'verification-failed':
        return t(
          'bots.feishu.verificationFailed',
          'Could not verify the original DM. Check the app’s permission to read private messages, then send the code again.'
        )
      case 'pairing':
        return t(
          'bots.feishu.pairing',
          'Send this code from your own Feishu account in a direct message to the app. It expires in five minutes.'
        )
      case 'listening':
        return t(
          'bots.feishu.listening',
          'Listening for your verified Feishu DMs, group topics and card actions.'
        )
      case 'retrying':
        return t(
          'bots.feishu.retrying',
          'Retrying. Check the connection settings, app permissions and long-connection subscription.'
        )
      case 'paused':
        return t('bots.feishu.paused', 'This bot is paused or disabled.')
      case 'expired':
        return t('bots.feishu.expired', 'Pairing expired. Disconnect and pair again.')
      case 'review':
        return t(
          'bots.feishu.review',
          'A delivery could not be confirmed. Check the original DM and the native chat before resending.'
        )
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
    >
      <DialogContent surface="security" aria-describedby={undefined}>
        <div className="flex items-center gap-2">
          <BotAppBrandLogo app={{ id: 'feishu-local' }} />
          <DialogTitle>{t('bots.feishu.title', 'Feishu on this host')}</DialogTitle>
        </div>
        <p className="text-sm text-muted-foreground" role="status">
          {state
            ? status(state.status)
            : state === null
              ? t('bots.feishu.hostError', 'Could not read the bot’s host.')
              : t('bots.feishu.loading', 'Checking the host…')}
        </p>
        {off && !manual ? (
          <div className="grid gap-3">
            {qr ? (
              <div className="flex flex-col items-center gap-3 rounded-lg border border-border/60 py-6">
                {qr.qrDataUrl ? (
                  <img
                    src={qr.qrDataUrl}
                    alt={t('bots.feishu.qrAlt', 'Feishu app QR code')}
                    width={192}
                    height={192}
                    className="block"
                  />
                ) : null}
                <p className="text-muted-foreground max-w-xs text-center text-xs">
                  {t(
                    'bots.feishu.scanHint',
                    'Scan with Feishu, then confirm the app. The code expires in {{minutes}} minutes.',
                    { minutes: Math.max(1, Math.round(qr.expireIn / 60)) }
                  )}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    openOwnedHttpLink(qr.url, {
                      sourceOwner:
                        target.kind === 'environment'
                          ? { kind: 'runtime', runtimeEnvironmentId: target.environmentId }
                          : target,
                      forceSystemBrowser: true
                    })
                  }
                >
                  {t('bots.feishu.openLink', 'Open in browser')}
                </Button>
              </div>
            ) : (
              <Button
                className="justify-self-start"
                disabled={busy}
                onClick={() => void register()}
              >
                {t('bots.feishu.create', 'Create Feishu app')}
              </Button>
            )}
            <Button
              variant="link"
              className="justify-self-start"
              onClick={() => {
                abandonQr()
                setManual(true)
                setError(false)
              }}
            >
              {t('bots.feishu.manual', 'Use credentials from an existing app')}
            </Button>
          </div>
        ) : null}
        {off && manual ? (
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="feishu-app-id">{t('bots.feishu.appId', 'App ID')}</Label>
              <Input
                id="feishu-app-id"
                autoComplete="off"
                spellCheck={false}
                value={appId}
                onChange={(e) => setAppId(e.target.value)}
                disabled={busy}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="feishu-secret">{t('bots.feishu.appSecret', 'App secret')}</Label>
              <Input
                id="feishu-secret"
                type="password"
                autoComplete="off"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                disabled={busy}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {t(
                'bots.feishu.sdkHelp',
                'Use the credentials from your Feishu app’s developer console. Orca stores the secret on the bot’s host.'
              )}
            </p>
          </div>
        ) : null}
        {off ? (
          <p className="text-xs text-muted-foreground">
            {t(
              'bots.feishu.scopes',
              'The app needs long connections, the Receive message event and the card action callback. If messages do not arrive, check them in the developer console and publish a version.'
            )}
          </p>
        ) : null}
        {state?.pairingText ? (
          <div className="space-y-2">
            <code className="block select-all break-all rounded-md bg-muted p-2 text-xs">
              {state.pairingText}
            </code>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void window.api.ui
                    .writeClipboardText(state.pairingText!)
                    .catch(() => setError(true))
                }
              >
                {t('bots.feishu.copyCode', 'Copy code')}
              </Button>
              {state.appId && /^cli_[a-zA-Z0-9]+$/.test(state.appId) ? (
                <Button
                  size="sm"
                  onClick={() =>
                    openOwnedHttpLink(
                      `https://applink.feishu.cn/client/bot/open?appId=${encodeURIComponent(state.appId!)}`,
                      {
                        sourceOwner:
                          target.kind === 'environment'
                            ? { kind: 'runtime', runtimeEnvironmentId: target.environmentId }
                            : target,
                        forceSystemBrowser: true
                      }
                    )
                  }
                >
                  {t('bots.feishu.openDm', 'Open Feishu DM')}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {t(
              'bots.feishu.error',
              'The Feishu app could not be connected. Try again, or enter the credentials of an existing app.'
            )}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          {state ? (
            <Button
              variant={off ? 'default' : 'outline'}
              disabled={
                busy ||
                (off &&
                  (!manual ||
                    !/^cli_[a-fA-F0-9]{16}$/.test(appId.trim()) ||
                    !/^[\x21-\x7e]{1,256}$/.test(secret)))
              }
              onClick={() => void (off ? connect() : disconnect())}
            >
              {off
                ? t('bots.feishu.pair', 'Pair my DM')
                : t('bots.feishu.disconnect', 'Disconnect Feishu')}
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
