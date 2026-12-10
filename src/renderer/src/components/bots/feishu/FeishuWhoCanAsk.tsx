import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import { updateBot } from '@/lib/bot-catalog'
import type { Bot } from '../../../../../shared/bot-types'
import type { FeishuLocalState, FeishuPlaces } from '../../../../../shared/bots/feishu-local'
import { FEISHU_ALL_MEMBERS, feishuMembersOf } from '../../../../../shared/bots/feishu-members'
import { BotWhoCanAskList } from '../BotWhoCanAskList'
import { useConfirmBotAccess } from '../bot-access-confirm'
import { botErrorMessage } from '../bot-presentation'
import { feishuCall } from './feishu-local-client'
import { useFeishuWhoCanAsk } from './use-feishu-who-can-ask'

function GroupAccess({
  bot,
  state,
  chat
}: {
  bot: Bot
  state: FeishuLocalState
  chat: FeishuPlaces['chats'][number]
}) {
  const t = useTranslate()
  const [saving, setSaving] = useState(false)
  const confirm = useConfirmBotAccess()
  const service = useFeishuWhoCanAsk(bot, state, chat.chat_id)
  const app = state.appId ?? ''
  const all = feishuMembersOf(bot.members, app, chat.chat_id).some(
    (member) => member.id === FEISHU_ALL_MEMBERS
  )
  const change = async (on: boolean) => {
    if (
      on &&
      !(await confirm({
        botName: bot.name,
        details: { bot, connector: 'feishu-local' },
        people: [
          {
            id: FEISHU_ALL_MEMBERS,
            name: t('bots.feishu.everyoneInGroup', 'Everyone in {{group}}', {
              group: chat.name || chat.chat_id
            })
          }
        ],
        connector: t('bots.feishu.name', 'Feishu'),
        workspace: chat.name || chat.chat_id
      }))
    ) {
      return
    }
    setSaving(true)
    const member = {
      id: FEISHU_ALL_MEMBERS,
      name: chat.name || chat.chat_id,
      source: 'feishu-local',
      workspaceId: app,
      chatId: chat.chat_id
    }
    await updateBot(bot, on ? { addMembers: [member] } : { removeMember: member }).catch(
      (error) => {
        toast.error(botErrorMessage(error))
      }
    )
    setSaving(false)
  }
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="text-sm">
          {t('bots.feishu.allowGroup', 'Allow everyone in this group')}
        </span>
        <Switch
          checked={all}
          disabled={saving}
          pending={saving ? 'saving' : undefined}
          aria-label={t('bots.feishu.allowGroup', 'Allow everyone in this group')}
          onCheckedChange={(on) => void change(on)}
        />
      </div>
      {all ? (
        <p className="text-xs text-muted-foreground">
          {t(
            'bots.feishu.allGroupHint',
            'Everyone in this group can ask, including new members. Every message must @mention the bot. Private-chat permissions are separate.'
          )}
        </p>
      ) : (
        <BotWhoCanAskList bot={bot} service={service} />
      )}
    </>
  )
}

export function FeishuWhoCanAsk({ bot, state }: { bot: Bot; state: FeishuLocalState }) {
  const t = useTranslate()
  const [read, setRead] = useState<{ key: string; chats: FeishuPlaces['chats'] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState('')
  const direct = useFeishuWhoCanAsk(bot, state)
  const key = JSON.stringify([bot.id, bot.hostId, state.appId, state.ownerId])
  useEffect(() => {
    if (!state.ownerId) {
      return
    }
    let active = true
    setFailed(false)
    void feishuCall<FeishuPlaces>(bot, 'chats').then(
      (places) => {
        if (active) {
          setRead({ key, chats: places.chats })
        }
      },
      () => {
        if (active) {
          setFailed(true)
        }
      }
    )
    return () => {
      active = false
    }
  }, [key, bot, state.ownerId, attempt])
  const chats = read?.key === key ? read.chats : null
  const chat = chats?.find((entry) => entry.chat_id === selected) ?? chats?.[0]
  const legacy = bot.members.some(
    (member) =>
      member.source === 'feishu-local' &&
      member.workspaceId === state.appId &&
      !member.chatId &&
      !member.direct
  )
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h3 className="text-xs font-medium text-muted-foreground">
        {t('bots.feishu.name', 'Feishu')}
      </h3>
      <div className="rounded-md border border-border bg-card p-3">
        <h4 className="mb-2 text-sm font-medium">
          {t('bots.feishu.groupPermissions', 'Group permissions')}
        </h4>
        {!state.ownerId ? (
          <p className="text-xs text-muted-foreground">{direct.notYet}</p>
        ) : failed ? (
          <div role="alert" className="flex items-center justify-between gap-2 text-xs">
            <span>{t('bots.feishu.groupListError', 'Couldn’t read the bot’s groups.')}</span>
            <Button size="xs" variant="outline" onClick={() => setAttempt((value) => value + 1)}>
              {t('bots.whoCanAsk.retry', 'Try again')}
            </Button>
          </div>
        ) : chats === null ? (
          <p role="status" className="text-xs text-muted-foreground">
            {t('bots.feishu.loading', 'Checking the host…')}
          </p>
        ) : chat ? (
          <>
            <Select value={chat.chat_id} onValueChange={setSelected}>
              <SelectTrigger
                className="mb-3 w-full"
                aria-label={t('bots.feishu.selectGroup', 'Select group')}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {chats.map((entry) => (
                  <SelectItem key={entry.chat_id} value={entry.chat_id}>
                    {entry.name || entry.chat_id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <GroupAccess key={chat.chat_id} bot={bot} state={state} chat={chat} />
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t('bots.feishu.noGroups', 'Add the bot to a group to configure group access.')}
          </p>
        )}
        {legacy ? (
          <p className="mt-3 text-xs text-muted-foreground">
            {t(
              'bots.feishu.legacyAccess',
              'Old group grants had no group scope. Grant access again for each group; those records no longer allow group messages.'
            )}
          </p>
        ) : null}
      </div>
      <div className="rounded-md border border-border bg-card p-3">
        <h4 className="mb-2 text-sm font-medium">
          {t('bots.feishu.directPermissions', 'Private-chat permissions')}
        </h4>
        <BotWhoCanAskList bot={bot} service={direct} />
      </div>
    </section>
  )
}
