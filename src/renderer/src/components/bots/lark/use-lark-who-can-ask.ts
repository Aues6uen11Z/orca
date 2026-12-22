import { useMemo } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { botLarkCalls } from '@/lib/bot-lark-calls'
import { useBotLark } from '@/lib/bot-lark-state'
import type { Bot, BotLarkApp } from '../../../../../shared/bot-types'
import { CONNECTOR_CLIENT_LIMITS } from '../../../../../shared/connectors/connector-cloud-contract'
import {
  LARK_ALL_MEMBERS,
  LARK_DIRECT_SOURCE,
  larkDirectMembersOf,
  larkGroupMembersOf
} from '../../../../../shared/bots/lark-members'
import type { BotWhoCanAskService } from '../BotWhoCanAskList'
import { larkCardFace } from './bot-lark-card-face'

/** A bot's Feishu/Lark app › people or groups with access, scoped by group or private chat. */
export function useLarkWhoCanAsk(bot: Bot, app: BotLarkApp, chatId?: string): BotWhoCanAskService {
  const t = useTranslate()
  const view = useBotLark(bot.hostId)
  const face = larkCardFace(app, view)
  const ready =
    face.kind === 'connected' ||
    face.kind === 'pending-admin' ||
    face.kind === 'pending-enable' ||
    face.kind === 'missing-send-permission'
  const service =
    app.region === 'feishu'
      ? t('bots.lark.service.feishu', 'Feishu')
      : t('bots.lark.service.lark', 'Lark')
  const tenant = face.live?.tenantName || app.tenantName || null
  const place = tenant || service
  const ownerId = face.live?.ownerOpenId ?? app.ownerOpenId ?? null
  const ownerName = face.live?.ownerName ?? app.ownerName ?? null

  return useMemo((): BotWhoCanAskService => {
    return {
      listed: (members) =>
        (chatId
          ? larkGroupMembersOf(members, app.appId, chatId)
          : larkDirectMembersOf(members, app.appId)
        ).filter((member) => member.id !== LARK_ALL_MEMBERS),
      stamp: chatId
        ? { source: 'lark', workspaceId: app.appId, chatId }
        : { source: LARK_DIRECT_SOURCE, workspaceId: app.appId },
      max: CONNECTOR_CLIENT_LIMITS.maxBotWorkspaceMembers,
      search: async (query) => {
        const res = await botLarkCalls(bot.hostId).people({ appId: app.appId, query })
        if (!res.ok) {
          return res
        }
        const members = res.value.people.map((p) => ({ id: p.openId, name: p.name || p.openId }))
        return {
          ok: true,
          value: { members, complete: res.value.complete ?? true }
        }
      },
      errorMessage: () =>
        t(
          'bots.lark.whoCanAsk.loadFailedWithGroups',
          'Could not load people or groups from {{service}}. Try again.',
          { service }
        ),
      searchPlaceholder: chatId
        ? t('bots.feishu.peopleSearch', 'Search by name or Feishu ID')
        : t('bots.lark.whoCanAsk.searchInWithGroups', 'Search groups or people in {{org}}', {
            org: place
          }),
      peopleHeading: t('bots.lark.whoCanAsk.peopleIn', 'People in {{org}}', { org: place }),
      addLabel: t('bots.whoCanAsk.addPeople', 'Add people'),
      noMatch: (query) => ({
        title: t(
          'bots.lark.whoCanAsk.noMatchWithGroups',
          'No group or person matching “{{query}}”',
          { query }
        ),
        detail: t(
          'bots.lark.whoCanAsk.noMatchWithGroupsDetail',
          'Groups {{name}} is in and people it has seen in {{org}} appear here.',
          { name: bot.name, org: place }
        )
      }),
      ownerId,
      ownerName,
      kind: 'lark',
      connector: service,
      workspace: tenant,
      outsiders: ready
        ? chatId
          ? t(
              'bots.feishu.groupAccessHint',
              'Only the people listed here can ask in this group. Every message, including topic replies, must @mention the bot.'
            )
          : t(
              'bots.feishu.directAccessHint',
              'Private chats are closed to others by default. People listed here can message the bot privately; this grants no group access.'
            )
        : null,
      notYet: t('bots.lark.whoCanAsk.notYet', 'Reconnect {{service}} to add people from {{org}}.', {
        service,
        org: place
      })
    }
  }, [
    app.appId,
    bot.hostId,
    bot.name,
    chatId,
    ownerId,
    ownerName,
    place,
    ready,
    service,
    tenant,
    t
  ])
}
