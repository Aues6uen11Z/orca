import { useTranslate } from '@/i18n/use-translate'
import { BOT_MAX_MEMBERS, type Bot } from '../../../../../shared/bot-types'
import type { FeishuLocalState } from '../../../../../shared/bots/feishu-local'
import type { BotWhoCanAskService, BotWhoCanAskFound } from '../BotWhoCanAskList'
import { feishuCall } from './feishu-local-client'
import {
  FEISHU_ALL_MEMBERS,
  FEISHU_DIRECT_SOURCE,
  feishuMembersOf
} from '../../../../../shared/bots/feishu-members'
import { useCallback } from 'react'

export function useFeishuWhoCanAsk(
  bot: Bot,
  state: FeishuLocalState,
  chatId?: string
): BotWhoCanAskService {
  const t = useTranslate()
  const app = state.appId ?? ''
  const search = useCallback(
    async (query: string) => {
      try {
        return {
          ok: true as const,
          value: await feishuCall<BotWhoCanAskFound>(bot, 'members', {
            botId: bot.id,
            query,
            chatId
          })
        }
      } catch {
        return {
          ok: false as const,
          error: t(
            'bots.feishu.peopleError',
            'Couldn’t read Feishu group members. Check the connection and the bot’s group-member permission.'
          )
        }
      }
    },
    [bot, chatId, t]
  )
  return {
    listed: (members) =>
      feishuMembersOf(members, app, chatId).filter((member) => member.id !== FEISHU_ALL_MEMBERS),
    stamp: {
      source: chatId ? 'feishu-local' : FEISHU_DIRECT_SOURCE,
      workspaceId: app,
      ...(chatId ? { chatId } : {})
    },
    max: BOT_MAX_MEMBERS,
    search,
    errorMessage: () =>
      t(
        'bots.feishu.peopleError',
        'Couldn’t read Feishu group members. Check the connection and the bot’s group-member permission.'
      ),
    searchPlaceholder: t('bots.feishu.peopleSearch', 'Search by name or Feishu ID'),
    peopleHeading: t('bots.feishu.peopleHeading', 'People in the bot’s Feishu groups'),
    noMatch: (query) => ({
      title: t('bots.feishu.peopleNoMatch', 'No matching person: {{query}}', { query }),
      detail: t(
        'bots.feishu.peopleHint',
        'Add the person and the bot to a group, then reopen this picker. Only people the bot can read are listed.'
      )
    }),
    ownerId: state.ownerId ?? null,
    ownerName: null,
    kind: 'feishu-local',
    connector: t('bots.feishu.name', 'Feishu'),
    workspace: null,
    outsiders: state.ownerId
      ? t(
          chatId ? 'bots.feishu.groupAccessHint' : 'bots.feishu.directAccessHint',
          chatId
            ? 'Only the people listed here can ask in this group. Every message, including topic replies, must @mention the bot.'
            : 'Private chats are closed to others by default. People listed here can message the bot privately; this grants no group access.'
        )
      : null,
    notYet: t(
      'bots.feishu.peoplePairFirst',
      'Connect and pair this Feishu app before adding people.'
    )
  }
}
