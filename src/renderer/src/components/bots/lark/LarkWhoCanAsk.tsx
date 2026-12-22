import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { updateBot } from '@/lib/bot-catalog'
import { botLarkCalls } from '@/lib/bot-lark-calls'
import type { Bot, BotLarkApp } from '../../../../../shared/bot-types'
import type { ConnectorLarkGroup } from '../../../../../shared/connector-bot-lark-contract'
import { LARK_ALL_MEMBERS, larkGroupMembersOf } from '../../../../../shared/bots/lark-members'
import { BotWhoCanAskList } from '../BotWhoCanAskList'
import { BotConnectorSection } from '../bot-connector-people'
import { useConfirmBotAccess } from '../bot-access-confirm'
import { botErrorMessage } from '../bot-presentation'
import { useLarkWhoCanAsk } from './use-lark-who-can-ask'

function GroupAccess({
  bot,
  app,
  chat
}: {
  bot: Bot
  app: BotLarkApp
  chat: ConnectorLarkGroup
}): React.JSX.Element {
  const t = useTranslate()
  const [saving, setSaving] = useState(false)
  const confirm = useConfirmBotAccess()
  const service = useLarkWhoCanAsk(bot, app, chat.chatId)
  const all = larkGroupMembersOf(bot.members, app.appId, chat.chatId).some(
    (member) => member.id === LARK_ALL_MEMBERS
  )
  const change = async (on: boolean): Promise<void> => {
    if (
      on &&
      !(await confirm({
        botName: bot.name,
        details: { bot, connector: 'lark', workspaceId: app.appId },
        people: [
          {
            id: LARK_ALL_MEMBERS,
            name: t('bots.feishu.everyoneInGroup', 'Everyone in {{group}}', {
              group: chat.name || chat.chatId
            })
          }
        ],
        connector: t('bots.feishu.name', 'Feishu'),
        workspace: chat.name || chat.chatId
      }))
    ) {
      return
    }
    setSaving(true)
    const member = {
      id: LARK_ALL_MEMBERS,
      name: chat.name || chat.chatId,
      source: 'lark',
      workspaceId: app.appId,
      chatId: chat.chatId
    }
    await updateBot(bot, on ? { addMembers: [member] } : { removeMember: member }).catch(
      (error: unknown) => {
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
            'bots.lark.whoCanAsk.allGroupHint',
            'Everyone in this group can ask, including new members. Private-chat permissions are separate.'
          )}
        </p>
      ) : (
        <BotWhoCanAskList bot={bot} service={service} />
      )}
    </>
  )
}

export function LarkWhoCanAsk({ bot, app }: { bot: Bot; app: BotLarkApp }): React.JSX.Element {
  const t = useTranslate()
  const [read, setRead] = useState<{ key: string; chats: ConnectorLarkGroup[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState('')
  const direct = useLarkWhoCanAsk(bot, app)
  const key = JSON.stringify([bot.id, bot.hostId, app.appId])
  useEffect(() => {
    if (!app.ownerOpenId) {
      return
    }
    let active = true
    setFailed(false)
    void botLarkCalls(bot.hostId)
      .people({ appId: app.appId, query: '' })
      .then(
        (res) => {
          if (!active) {
            return
          }
          if (res.ok) {
            setRead({ key, chats: res.value.groups ?? [] })
          } else {
            setFailed(true)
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
  }, [key, bot.hostId, app.appId, app.ownerOpenId, attempt])
  const chats = read?.key === key ? read.chats : null
  const chat = chats?.find((entry) => entry.chatId === selected) ?? chats?.[0]
  return (
    <>
      <BotConnectorSection title={t('bots.feishu.groupPermissions', 'Group permissions')}>
        {!app.ownerOpenId ? (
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
            <Select value={chat.chatId} onValueChange={setSelected}>
              <SelectTrigger
                className="mb-3 w-full"
                aria-label={t('bots.feishu.selectGroup', 'Select group')}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {chats.map((entry) => (
                  <SelectItem key={entry.chatId} value={entry.chatId}>
                    {entry.name || entry.chatId}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <GroupAccess key={chat.chatId} bot={bot} app={app} chat={chat} />
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t('bots.feishu.noGroups', 'Add the bot to a group to configure group access.')}
          </p>
        )}
      </BotConnectorSection>
      <BotConnectorSection title={t('bots.feishu.directPermissions', 'Private-chat permissions')}>
        <BotWhoCanAskList bot={bot} service={direct} />
      </BotConnectorSection>
    </>
  )
}
