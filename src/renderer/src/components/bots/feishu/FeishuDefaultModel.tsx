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
import { useAgentLaunchPickerInventory } from '@/components/agent/use-agent-launch-picker-inventory'
import { agentPickerModels } from '../../../../../shared/agent-launch/picker/agent-launch-picker-catalog'
import type { Bot } from '../../../../../shared/bot-types'
import type { FeishuLocalState } from '../../../../../shared/bots/feishu-local'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { BotConnectorSection } from '../bot-connector-people'
import { botErrorMessage } from '../bot-presentation'
import { useBotAgentMenu } from '../use-bot-agent-choices'
import { feishuCall } from './feishu-local-client'

const FOLLOW_BOT = '__follow_bot__'

/** The model new Feishu conversations start on; kept with the Feishu connection, apart from the chat model. */
export function FeishuDefaultModel({
  bot,
  state
}: {
  bot: Bot
  state: FeishuLocalState
}): React.JSX.Element {
  const t = useTranslate()
  const [saving, setSaving] = useState(false)
  const worktreeId = folderWorkspaceKey(bot.folderWorkspaceId)
  const menu = useBotAgentMenu(bot.hostId, true, bot.agent)
  const entries = useAgentLaunchPickerInventory(worktreeId, menu.model, true, bot.agent)
  const entry = entries.find((candidate) => candidate.agent === bot.agent)
  const models = entry ? agentPickerModels(entry, 'chat').filter((model) => !model.hidden) : []
  const current = state.defaultModel ?? null
  const change = async (next: string): Promise<void> => {
    const model = next === FOLLOW_BOT ? null : next
    setSaving(true)
    try {
      await feishuCall(bot, 'setDefaultModel', { botId: bot.id, model })
    } catch (error) {
      toast.error(botErrorMessage(error))
    }
    setSaving(false)
  }
  return (
    <BotConnectorSection title={t('bots.feishu.defaultModelTitle', 'Default model for new chats')}>
      <Select
        value={current ?? FOLLOW_BOT}
        onValueChange={(next) => void change(next)}
        disabled={saving}
      >
        <SelectTrigger
          className="w-full"
          aria-label={t('bots.feishu.defaultModelTitle', 'Default model for new chats')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={FOLLOW_BOT}>
            {t('bots.feishu.defaultModelFollowBot', 'Follow the bot’s model')}
          </SelectItem>
          {models.map((model) => (
            <SelectItem key={model.id} value={model.id}>
              {model.label}
            </SelectItem>
          ))}
          {current && !models.some((model) => model.id === current) ? (
            <SelectItem value={current}>{current}</SelectItem>
          ) : null}
        </SelectContent>
      </Select>
      <p className="mt-1.5 text-xs leading-4 text-muted-foreground">
        {t(
          'bots.feishu.defaultModelHint',
          'New conversations opened from Feishu start on this model. It is separate from your chat model; existing conversations keep theirs.'
        )}
      </p>
    </BotConnectorSection>
  )
}
