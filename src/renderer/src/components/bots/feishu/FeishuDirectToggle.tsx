import { useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { Switch } from '@/components/ui/switch'
import { updateBot } from '@/lib/bot-catalog'
import { botErrorMessage } from '../bot-presentation'
import type { Bot, BotMember } from '../../../../../shared/bot-types'

/** Whether a person who can ask in the bot's groups may also message it privately. */
export function FeishuDirectToggle({ bot, member }: { bot: Bot; member: BotMember }) {
  const t = useTranslate()
  const [saving, setSaving] = useState(false)
  const name = member.name || member.id
  const set = async (direct: boolean): Promise<void> => {
    setSaving(true)
    const plain = { ...member }
    delete plain.direct
    try {
      await updateBot(bot, {
        removeMember: { id: member.id, source: 'feishu-local', workspaceId: member.workspaceId },
        addMembers: [direct ? { ...plain, direct: true } : plain]
      })
    } catch (error) {
      toast.error(botErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }
  return (
    <span className="flex shrink-0 items-center gap-1">
      <span className="text-muted-foreground">{t('bots.feishu.direct', 'Private chat')}</span>
      <Switch
        size="compact"
        checked={Boolean(member.direct)}
        disabled={saving}
        pending={saving ? 'saving' : undefined}
        onCheckedChange={(checked) => void set(checked)}
        aria-label={t('bots.feishu.directToggle', 'Let {{name}} message {{bot}} privately', {
          name,
          bot: bot.name
        })}
      />
    </span>
  )
}
