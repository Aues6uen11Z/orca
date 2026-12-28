import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { botLarkCalls } from '@/lib/bot-lark-calls'
import type { Bot, BotLarkApp } from '#shared/bot-types'
import { BotConnectorSection } from '../connectors/bot-connector-people'
import { botErrorMessage } from '../core/bot-presentation'

export function LarkCliSection({ bot, app }: { bot: Bot; app: BotLarkApp }): React.JSX.Element {
  const t = useTranslate()
  const [sending, setSending] = useState(false)
  const authorize = async (): Promise<void> => {
    setSending(true)
    try {
      const res = await botLarkCalls(bot.hostId).authorizeLarkCli({ appId: app.appId })
      if (res.ok && res.value.sent) {
        toast.success(
          t('bots.lark.larkCli.sent', 'lark-cli authorization link sent to your Feishu DM.')
        )
      } else {
        toast.error(
          t('bots.lark.larkCli.failed', 'Could not send the lark-cli authorization link.')
        )
      }
    } catch (error: unknown) {
      toast.error(botErrorMessage(error))
    }
    setSending(false)
  }
  return (
    <BotConnectorSection title={t('bots.lark.larkCli.title', 'lark-cli')}>
      <p className="mb-3 text-xs leading-5 text-muted-foreground">
        {t(
          'bots.lark.larkCli.description',
          'Orca binds lark-cli to this app and sends your owner a one-time authorization link when it connects. Send a new link if it expired.'
        )}
      </p>
      <Button size="xs" variant="outline" disabled={sending} onClick={() => void authorize()}>
        {t('bots.lark.larkCli.send', 'Send authorization link')}
      </Button>
    </BotConnectorSection>
  )
}
