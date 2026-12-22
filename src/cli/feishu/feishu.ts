// `orca feishu post|chats`: a bot's Feishu verbs, through its host and the bot's own Feishu app there.
import { randomUUID } from 'node:crypto'
import { LARK_POST_REF, type LarkPostPlaces } from '../../shared/bots/lark-post'
import type { CommandHandler } from '../dispatch/dispatch'
import { getRequiredStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { formatActionResult } from '../slack/slack-action-format'
import { readMessageText } from '../slack/slack-action-args'
import { callAct, sessionOf } from '../slack/slack'

export const FEISHU_HANDLERS: Record<string, CommandHandler> = {
  'feishu post': async ({ flags, client, json, cwd }) => {
    const sessionId = sessionOf()
    const group = getRequiredStringFlag(flags, 'ref').trim()
    const answer = await callAct(client, {
      sessionId,
      verb: 'post',
      ref: `${LARK_POST_REF}${group}`,
      // Minted once here, so the host's retries after a lost answer post it at most once.
      args: { text: await readMessageText(flags, cwd, true), postId: randomUUID() }
    })
    printResult(answer, json, (value) => formatActionResult('post', value))
  },
  'feishu chats': async ({ client, json }) => {
    const answer = await callAct<LarkPostPlaces>(client, {
      sessionId: sessionOf(),
      verb: 'places',
      ref: LARK_POST_REF,
      args: {}
    })
    printResult(answer, json, (value) => formatLarkPostPlaces(value))
  }
}

function formatLarkPostPlaces(places: LarkPostPlaces): string {
  return [
    `Bot: ${places.bot.name} (app ${places.bot.appId})`,
    ...places.chats.map((chat) => `${chat.chat_id}  ${chat.name || '(no name)'}`)
  ].join('\n')
}
