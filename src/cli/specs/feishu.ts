import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import { TEXT_FILE } from './slack'

export const FEISHU_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['feishu', 'post'],
    summary: 'Post a message in a Feishu group or private chat as this bot',
    usage: 'orca feishu post <group|me> (<text> | --text-file <path|->) [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'ref', 'text', 'text-file'],
    positionalArgs: ['ref', 'text'],
    notes: [
      "Run it from a bot's chat or one of its automation runs; it acts as that bot's own Feishu app, on the host it is connected from.",
      'A group is its chat id (oc_…) or the name of one group the bot is in. Quote names with spaces.',
      '`me` sends privately to the owner who paired this bot, and a person’s open id (ou_…) sends privately to them.',
      'The post is a new message, not a reply in a topic: it wakes no Orca bot. To answer the Feishu topic that woke you, use `orca bot reply`.',
      'Text is Markdown.',
      TEXT_FILE
    ]
  },
  {
    path: ['feishu', 'chats'],
    summary: 'Show this bot’s Feishu app name and the groups it is in',
    usage: 'orca feishu chats [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      "Run it from a bot's chat or one of its automation runs; it acts as that bot's own Feishu app, on the host it is connected from.",
      'Each group is its chat id (oc_…) and name, as `orca feishu post <group>` takes them.'
    ]
  }
]
