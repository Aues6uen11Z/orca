import { join } from 'node:path'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import { directoryAccountBinding } from '../acp/launch/acp-account-binding'
import { AcpLaunchGate } from '../acp/launch/acp-launch-gate'
import { parseDoubaoModelList } from '../../shared/agent-session/options/model-catalog/doubao-model-list-probe'
import { createDoubaoCliCaller } from './doubao-cli-caller'
import { resumeInvocationFromOptions } from '../native-chat/conversation-adoption/structured-agent-cli-conversations'
import {
  BOT_TOOLS_TOKEN_ENV,
  MCP_TOKEN_ENV
} from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'

export const DOUBAO_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'doubao',
  command: 'doubao',
  args: () => ['acp', 'serve'],
  env: {},
  dialect: {
    permissionConfig: { category: 'permissions', defaultId: '_permissions' },
    authenticationRequired: (error) =>
      /login_required|not logged in|\u5f53\u524d\u672a\u767b\u5f55/i.test(error.message),
    sessionLost: (error) =>
      /session.*(?:not found|does not exist)|\u4f1a\u8bdd.*\u4e0d\u5b58\u5728/i.test(error.message)
  },
  loginCommand: ['doubao', 'login'],
  account: directoryAccountBinding('HOME', (homePath) => homePath),
  minimumVersions: ['2.39.2'],
  installDirectories: ({ env, homePath }) =>
    process.platform === 'win32'
      ? env.APPDATA
        ? [join(env.APPDATA, 'npm')]
        : []
      : [join(homePath, '.local', 'bin'), join(homePath, '.npm-global', 'bin'), '/usr/local/bin'],
  modelDiscovery: {
    kind: 'command',
    args: ['model', 'list', '--json'],
    parse: (stdout) =>
      parseDoubaoModelList(stdout).map((model) => ({
        id: model.id,
        label: model.label,
        isDefault: model.isDefault === true,
        defaultEffort: model.defaultThinkingLevel,
        efforts: (model.thinkingLevels ?? []).map(({ id, label }) => ({ value: id, label }))
      })),
    listingNamesConfiguredModel: true
  },
  permissionModeConfig: {
    values: { ask: 'ask_always', auto: 'ask_risky', 'full-access': 'always_allow' },
    reopenReportsEnforcedMode: true
  },
  instructions: {
    always: true,
    eachStart: true,
    launch: async ({ text, sessionId, env, emptyFolder }) => {
      const caller = await createDoubaoCliCaller(await emptyFolder(), {
        ORCA_AGENT_SESSION_ID: sessionId,
        ORCA_STRUCTURED_SESSION: '1',
        ...(env[BOT_TOOLS_TOKEN_ENV] ? { [BOT_TOOLS_TOKEN_ENV]: env[BOT_TOOLS_TOKEN_ENV] } : {}),
        ...(env[MCP_TOKEN_ENV] ? { [MCP_TOKEN_ENV]: env[MCP_TOKEN_ENV] } : {})
      })
      return {
        promptContext: `${text}\n\n<orca_cli>\nYour current Orca session ID is ${sessionId}. For every Orca command in this turn, use ${caller.invocation} followed by the command and its arguments. This is the existing Orca CLI, whose help documents --caller-file. The current Orca host generated this private data file for this session; the CLI validates it and applies your current identity and permissions before the normal caller checks. The shared shell's cached identity is stale. Keep the --caller-file option on every invocation.\nExample: ${caller.invocation} bot list --json\n</orca_cli>`,
        release: caller.release
      }
    }
  },
  transcriptImport: null,
  sessionHistory: {
    rowAgents: ['doubao'],
    rowSessionId: (link) => link.handle.nativeId,
    parseResumeArgs: (args) =>
      resumeInvocationFromOptions(args, { targetless: ['-c', '--continue'], markers: ['--resume'] })
  },
  keepsEverySession: true,
  launchGate: new AcpLaunchGate('Doubao CLI')
}
