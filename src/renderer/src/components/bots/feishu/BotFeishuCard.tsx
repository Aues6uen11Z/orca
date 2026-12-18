import React, { useState } from 'react'
import { Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../shared/bot-types'
import type { FeishuLocalState } from '../../../../../shared/bots/feishu-local'
import { FeishuIcon } from '../../icons/FeishuIcon'
import { AttentionDot } from '../AttentionDot'
import { BotConnectorRow } from '../BotConnectorRow'
import { BotConnectorSection } from '../bot-connector-people'
import { BotHowToAsk, HOW_TO_ASK_ESCAPED } from '../BotHowToAsk'
import type { BotConnectorStatus } from '../bot-connector-row-parts'
import { FeishuDefaultModel } from './FeishuDefaultModel'
import { FeishuWhoCanAsk } from './FeishuWhoCanAsk'
import { BotFeishuSetup } from './BotFeishuSetup'
import { useFeishuWhoCanAsk } from './use-feishu-who-can-ask'

type FeishuStatusView = { status: BotConnectorStatus | null; detail?: string }

function feishuStatus(
  state: FeishuLocalState,
  t: ReturnType<typeof useTranslate>
): FeishuStatusView {
  switch (state.status) {
    case 'listening':
      return { status: null }
    case 'connecting':
      return {
        status: { label: t('bots.feishu.statusConnecting', 'Connecting'), tone: 'neutral' }
      }
    case 'pairing':
      return {
        status: { label: t('bots.feishu.statusPairing', 'Pairing needed'), tone: 'attention' },
        detail: t(
          'bots.feishu.pairing',
          'Send this code from your own Feishu account in a direct message to the app. It expires in five minutes.'
        )
      }
    case 'expired':
      return {
        status: { label: t('bots.feishu.statusExpired', 'Pairing expired'), tone: 'attention' },
        detail: t('bots.feishu.expired', 'Pairing expired. Disconnect and pair again.')
      }
    case 'verification-failed':
      return {
        status: {
          label: t('bots.feishu.statusVerificationFailed', 'Verification failed'),
          tone: 'attention'
        },
        detail: t(
          'bots.feishu.verificationFailed',
          'Could not verify the original DM. Check the app’s permission to read private messages, then send the code again.'
        )
      }
    case 'review':
      return {
        status: { label: t('bots.feishu.statusReview', 'Needs review'), tone: 'attention' },
        detail: t(
          'bots.feishu.review',
          'A delivery could not be confirmed. Check the original DM and the native chat before resending.'
        )
      }
    case 'retrying':
      return {
        status: { label: t('bots.feishu.statusRetrying', 'Retrying'), tone: 'warning' },
        detail: t(
          'bots.feishu.retrying',
          'Retrying. Check the connection settings, app permissions and long-connection subscription.'
        )
      }
    case 'upload-permission':
      return {
        status: {
          label: t('bots.feishu.statusUploadPermission', 'Upload permission missing'),
          tone: 'warning'
        },
        detail: t(
          'bots.feishu.uploadPermission',
          'Enable IM file upload under App identity (tenant), then publish the permission. A user-only grant cannot authorize bot uploads.'
        )
      }
    case 'credentials-required':
      return {
        status: {
          label: t('bots.feishu.statusCredentialsRequired', 'Credentials unreadable'),
          tone: 'attention'
        },
        detail: t(
          'bots.feishu.credentialsRequired',
          'The host could not open the stored app secret. Disconnect and connect the app again.'
        )
      }
    case 'disconnect-failed':
      return {
        status: {
          label: t('bots.feishu.statusDisconnectFailed', 'Disconnect failed'),
          tone: 'attention'
        },
        detail: t(
          'bots.feishu.disconnectFailed',
          'The listener has stopped. Disconnect again to release this app.'
        )
      }
    case 'paused':
      return {
        status: { label: t('bots.feishu.statusPaused', 'Paused'), tone: 'neutral' },
        detail: t('bots.feishu.paused', 'This bot is paused or disabled.')
      }
    case 'off':
      return { status: null }
  }
}

export function BotFeishuCard({
  bot,
  state
}: {
  bot: Bot
  state: FeishuLocalState
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const people = useFeishuWhoCanAsk(bot, state)
  const face = feishuStatus(state, t)
  const appName = state.appId ?? t('bots.feishu.name', 'Feishu')
  const howToAsk = t(
    'bots.feishu.howToAsk',
    'Send a direct message to <code>{{app}}</code>, or mention <code>@{{name}}</code> in a group. Every group message, including topic replies, must mention the bot.',
    { app: appName, name: bot.name, ...HOW_TO_ASK_ESCAPED }
  )
  const lead = face.detail ? (
    <div className="mb-2 rounded-lg border border-border bg-card p-3">
      <div className="flex items-center gap-2">
        <AttentionDot />
        <p className="min-w-0 flex-1 text-xs font-medium text-foreground">{face.status?.label}</p>
        <Button size="xs" variant="outline" onClick={() => setOpen(true)}>
          {t('bots.feishu.settings', 'Connection settings')}
        </Button>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{face.detail}</p>
      {state.pairingText ? (
        <code className="mt-1.5 block select-all break-all rounded-md bg-muted p-2 text-xs">
          {state.pairingText}
        </code>
      ) : null}
    </div>
  ) : undefined
  return (
    <BotConnectorRow
      bot={bot}
      connector={{ id: 'feishu-local', Icon: FeishuIcon }}
      name={t('bots.feishu.name', 'Feishu')}
      description={t(
        'bots.feishu.connectorDescription',
        'Direct messages and group mentions with your Feishu bot'
      )}
      status={face.status}
      howToAsk={howToAsk}
      people={people}
      lead={lead}
      extra={[
        {
          key: 'connection-settings',
          label: t('bots.feishu.settings', 'Connection settings'),
          icon: <Settings />,
          onClick: () => setOpen(true)
        }
      ]}
      body={
        <>
          <BotConnectorSection title={t('bots.connector.howToAsk', 'How to ask')}>
            <p className="mb-3 text-xs leading-5 text-muted-foreground">
              <BotHowToAsk text={howToAsk} />
            </p>
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
                {appName}
              </span>
              <Button size="xs" variant="outline" onClick={() => setOpen(true)}>
                <Settings />
                {t('bots.feishu.settings', 'Connection settings')}
              </Button>
            </div>
          </BotConnectorSection>
          <FeishuDefaultModel bot={bot} state={state} />
          <FeishuWhoCanAsk bot={bot} state={state} />
        </>
      }
    >
      {open ? <BotFeishuSetup bot={bot} onClose={() => setOpen(false)} /> : null}
    </BotConnectorRow>
  )
}
