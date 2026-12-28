import { spawnSync } from 'node:child_process'
import { resolvePnpmCliInvocation } from '../tool-invocation/pnpm-cli-invocation.mjs'

const tests = [
  'src/main/traex',
  'src/main/doubao',
  'src/main/lark/lark-personal-features.test.ts',
  'src/main/runtime/agent-session/naming/structured-chat-naming-runtime.test.ts',
  'src/main/lark/lark-quoted-message.test.ts',
  'src/main/lark/lark-bridge.test.ts',
  'src/main/lark/lark-cli-profile.test.ts',
  'src/main/lark/lark-post.test.ts',
  'src/main/lark/lark-register-client.test.ts',
  'src/main/bots/chats/bot-chat-session.test.ts',
  'src/main/bots/chats/bot-start-options.test.ts',
  'src/main/external-conversations/external-conversation-bots.test.ts',
  'src/main/acp/options/acp-permission-option.test.ts',
  'src/cli/runtime/agent-session-caller-file.test.ts',
  'src/main/managed-server/activation/orcad-update-plan.test.ts',
  'src/main/host/personal-file-secret-store.test.ts',
  'src/renderer/src/store/slices/runtime-host-updates/remote-server-updates.test.ts',
  'src/renderer/src/components/native-chat/conversation/slots/native-chat-running-turn-fold.test.ts',
  'src/renderer/src/components/bots/lark/BotLarkSetupDialog.test.tsx',
  'src/shared/native-chat/input/commands/native-chat-bot-new-command.test.ts',
  'src/shared/updater/personal-update-feed.test.ts',
  'config/scripts/orcad-distribution/template/stamp-packaged-orcad-app-version.test.mjs'
]

const { command, prefixArgs, shell } = resolvePnpmCliInvocation()
const result = spawnSync(command, [...prefixArgs, 'test', ...tests, '--maxWorkers=2'], {
  env: { ...process.env, ORCA_BACKGROUND_LAUNCH: '1' },
  stdio: 'inherit',
  shell
})
if (result.error) {
  throw result.error
}
process.exitCode = result.status ?? 1
