import React, { useState } from 'react'
import { Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../shared/bot-types'
import type { FeishuLocalState } from '../../../../../shared/bots/feishu-local'
import { FeishuIcon } from '../../icons/FeishuIcon'
import { BotConnectorRow } from '../BotConnectorRow'
import { BotConnectorSection } from '../bot-connector-people'
import { BotHowToAsk, HOW_TO_ASK_ESCAPED } from '../BotHowToAsk'
import type { BotConnectorStatus } from '../bot-connector-row-parts'
import { FeishuDefaultModel } from './FeishuDefaultModel'
import { FeishuWhoCanAsk } from './FeishuWhoCanAsk'
import { BotFeishuSetup } from './BotFeishuSetup'
import { useFeishuWhoCanAsk } from './use-feishu-who-can-ask'

function feishuStatus(
  state: FeishuLocalState,
  t: ReturnType<typeof useTranslate>
): BotConnectorStatus | null {
  if (state.status === 'listening' || state.status === 'connecting') {
    return null
  }
  return { label: t('bots.feishu.statusNeedsAttention', 'Needs attention'), tone: 'attention' }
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
  const appName = state.appId ?? t('bots.feishu.name', 'Feishu')
  const howToAsk = t(
    'bots.feishu.howToAsk',
    'Send a direct message to <code>{{app}}</code>, or mention <code>@{{name}}</code> in a group. Every group message, including topic replies, must mention the bot.',
    { app: appName, name: bot.name, ...HOW_TO_ASK_ESCAPED }
  )
  return (
    <BotConnectorRow
      bot={bot}
      connector={{ id: 'feishu-local', Icon: FeishuIcon }}
      name={t('bots.feishu.name', 'Feishu')}
      description={t(
        'bots.feishu.connectorDescription',
        'Direct messages and group mentions with your Feishu bot'
      )}
      status={feishuStatus(state, t)}
      howToAsk={howToAsk}
      people={people}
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
