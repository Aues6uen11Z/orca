// `orca feishu post|chats`: a bot's Feishu verbs, through its host and the bot's own Feishu app there.
import { randomUUID } from 'node:crypto'
import { LARK_POST_REF, type LarkPostPlaces } from '#shared/bots/lark-post'
import type { CommandHandler } from '../dispatch/dispatch'
import { getRequiredStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { formatActionResult } from '../slack/slack-action-format'
import { botSessionIdFor, callChatAct, readMessageText } from '../chat-apps/chat-app-cli'

export const FEISHU_HANDLERS: Record<string, CommandHandler> = {
  'feishu post': async ({ flags, client, json, cwd }) => {
    const sessionId = botSessionIdFor('feishu')
    const group = getRequiredStringFlag(flags, 'ref').trim()
    const answer = await callChatAct(
      client,
      {
        sessionId,
        verb: 'post',
        ref: `${LARK_POST_REF}${group}`,
        // Minted once here, so the host's retries after a lost answer post it at most once.
        args: { text: await readMessageText(flags, cwd, true), postId: randomUUID() }
      },
      { command: 'feishu' }
    )
    printResult(answer, json, (value) => formatActionResult('post', value))
  },
  'feishu chats': async ({ client, json }) => {
    const answer = await callChatAct<LarkPostPlaces>(
      client,
      {
        sessionId: botSessionIdFor('feishu'),
        verb: 'places',
        ref: LARK_POST_REF,
        args: {}
      },
      { command: 'feishu' }
    )
    printResult(answer, json, (value) => formatLarkPostPlaces(value))
  }
}

function formatLarkPostPlaces(places: LarkPostPlaces): string {
  return [
    `Bot: ${places.bot.name} (app ${places.bot.appId})`,
    ...places.chats.map((chat) => `${chat.chat_id}  ${chat.name || '(no name)'}`)
  ].join('\n')
}
