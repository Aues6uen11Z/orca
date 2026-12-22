import { useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { botLarkApps, type Bot, type BotLarkApp } from '../../../../../shared/bot-types'
import type { LarkGroupConversationMode as Mode } from '../../../../../shared/connector-bot-lark-contract'
import { updateBot } from '@/lib/bot-catalog'
import { BotConnectorSection } from '../bot-connector-people'
import { botErrorMessage } from '../bot-presentation'

export function LarkGroupConversationMode({
  bot,
  app
}: {
  bot: Bot
  app: BotLarkApp
}): React.JSX.Element {
  const t = useTranslate()
  const [saving, setSaving] = useState(false)
  const current: Mode = app.groupConversationMode ?? 'topic'
  const change = async (next: Mode): Promise<void> => {
    setSaving(true)
    try {
      await updateBot(bot, {
        larkApps: botLarkApps(bot).map((entry) =>
          entry.appId === app.appId ? { ...entry, groupConversationMode: next } : entry
        )
      })
    } catch (error) {
      toast.error(botErrorMessage(error))
    }
    setSaving(false)
  }
  return (
    <BotConnectorSection title={t('bots.lark.groupMode.title', 'Group conversation mode')}>
      <Select
        value={current}
        onValueChange={(next) => {
          if (next === 'topic' || next === 'shared') {
            void change(next)
          }
        }}
        disabled={saving}
      >
        <SelectTrigger
          className="w-full"
          aria-label={t('bots.lark.groupMode.title', 'Group conversation mode')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="topic">
            {t('bots.lark.groupMode.topic', 'New topic for each @mention')}
          </SelectItem>
          <SelectItem value="shared">
            {t('bots.lark.groupMode.shared', 'Share one conversation for all top-level messages')}
          </SelectItem>
        </SelectContent>
      </Select>
      <p className="mt-1.5 text-xs leading-4 text-muted-foreground">
        {current === 'shared'
          ? t(
              'bots.lark.groupMode.sharedHint',
              'All top-level messages in a group share one conversation. Native topics still keep their own conversation.'
            )
          : t(
              'bots.lark.groupMode.topicHint',
              'Each @mention at the top level opens a new Feishu topic with its own conversation; replies inside that topic continue it.'
            )}
      </p>
    </BotConnectorSection>
  )
}
