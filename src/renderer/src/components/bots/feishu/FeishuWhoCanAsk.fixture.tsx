import { defineFixture } from '../../../component-fixtures/component-fixture'
import { ConfirmationDialogProvider } from '../../dismiss/confirmation/confirmation-dialog'
import { base, stub } from '../bot-connectors-host-fixture'
import { FeishuWhoCanAsk } from './FeishuWhoCanAsk'
import type { Bot } from '../../../../../shared/bot-types'

const bot: Bot = {
  ...base,
  name: 'Researcher',
  avatar: null,
  google: false,
  permissionMode: 'ask',
  members: [
    {
      id: 'ou_alice',
      name: 'Alice',
      source: 'feishu-local',
      workspaceId: 'cli_test',
      chatId: 'oc_design'
    },
    {
      id: 'ou_agent',
      name: 'Research assistant',
      source: 'feishu-local',
      workspaceId: 'cli_test',
      chatId: 'oc_design',
      kind: 'app'
    },
    { id: 'ou_bob', name: 'Bob', source: 'feishu-local-p2p', workspaceId: 'cli_test' }
  ]
}
function setup() {
  stub({ linearLinked: false, composio: false, bots: [bot] })
  const previous = window.api.runtime.call
  Reflect.set(window.api.runtime, 'call', async (args: Parameters<typeof previous>[0]) => {
    if (args.method === 'bots.feishuLocal.chats') {
      return {
        ok: true,
        result: {
          bot: { name: 'Researcher', appId: 'cli_test' },
          chats: [
            { chat_id: 'oc_design', name: 'Design team' },
            { chat_id: 'oc_engineering', name: 'Engineering' }
          ]
        }
      }
    }
    if (args.method === 'bots.feishuLocal.members') {
      return {
        ok: true,
        result: {
          members: [
            { id: 'ou_alice', name: 'Alice' },
            { id: 'ou_agent', name: 'Research assistant', app: true },
            { id: 'ou_bob', name: 'Bob' }
          ],
          complete: true
        }
      }
    }
    return previous(args)
  })
}
export const scoped = defineFixture({
  width: 360,
  setup,
  render: () => (
    <ConfirmationDialogProvider>
      <FeishuWhoCanAsk
        bot={bot}
        state={{ status: 'listening', appId: 'cli_test', ownerId: 'ou_owner' }}
      />
    </ConfirmationDialogProvider>
  )
})
