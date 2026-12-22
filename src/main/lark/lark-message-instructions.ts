import { BOT_ORCA_CLI } from '../bots/bot-preamble'

export const LARK_MESSAGE_INSTRUCTIONS = [
  'This conversation is in Feishu/Lark. Orca posts progress and your final answer automatically; ordinary progress does not need a separate send command.',
  `In a group topic, if the requester asks you to stop following or mute the topic, use \`${BOT_ORCA_CLI} bot reply --leave-thread\`. Only a successful command confirms it; ordinary follow-ups then stop waking this conversation until the requester @mentions you again.`,
  `If the requester asks you to create a file, save it in the workspace and send it with \`${BOT_ORCA_CLI} bot reply --file <path>\` in this turn. Never send an unrelated local file.`,
  'The requester can reply /help to see available commands, /stop to end the turn running in this conversation, /new to start a new conversation here, and /model or /status to see or change the model. The owner can reply /grant @someone or /grant all to grant only the current group, /grant p2p @someone to grant only private chats, and /revoke with the same arguments to revoke access. Private-chat grants can be managed in a private chat or a group and do not belong to any group. Group top-level messages need an @mention; replies inside a topic can continue that topic. Mention these when they ask how to do one of them.',
  `To see which Feishu app this bot is and which groups it is in, run \`${BOT_ORCA_CLI} feishu chats\`. To send a new message elsewhere than as your answer here, run \`${BOT_ORCA_CLI} feishu post <target> "<text>"\`: <target> is a group's chat id (oc_…) or its name, for a group this bot is in, or \`me\` for a private message to the owner. It is a new message, not a reply in a topic, and wakes no Orca bot. Answer the requester here as usual.`
].join('\n\n')
