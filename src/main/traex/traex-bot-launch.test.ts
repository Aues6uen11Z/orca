import { expect, it, vi } from 'vitest'
import { BOT_TOOLS_TOKEN_ENV } from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { SessionMcpTools } from '../mcp-servers/session-mcp-tools'
import { traexLaunchPart } from './traex-launch-resolution'

vi.mock('../agent-launch/preflight/agent-cli-version-probe', () => ({
  checkAgentCliVersion: async () => ({ status: 'ready', version: '0.214.1' })
}))

it('delivers bot instructions and tools to a Trae app-server thread', async () => {
  const tools = await SessionMcpTools.for(
    { grant: async () => ({ origin: 'http://127.0.0.1:1', token: 'bot-token' }) },
    { bot: { botId: 'bot-1', folder: '/bot' }, agent: 'trae' },
    {
      own: [
        {
          name: 'docs',
          command: 'npx',
          args: ['docs-mcp'],
          env: { DOCS_TOKEN: 'token' }
        }
      ]
    }
  )
  const instructions = vi.fn(async () => 'Bot instructions')
  const linkedSkills = {
    root: null,
    projects: [
      {
        name: 'Docs',
        repoPath: '/repo',
        skills: [
          {
            name: 'review',
            description: 'Review documentation',
            skillFile: '/repo/skills/review/SKILL.md'
          }
        ]
      }
    ]
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: traexLaunchPart reads only the launch basis members supplied by this focused contract test.
  const basis = {
    record: {
      sessionId: 'trae-bot',
      accountHome: { variable: 'TRAECLI_HOME', path: '/trae-home' },
      providerHandleChain: [],
      options: {}
    },
    launchDirectory: async () => '/bot',
    environment: async () => ({ PATH: process.env.PATH ?? '' }),
    commandSettings: () => ({ agentCmdOverrides: { trae: process.execPath } }),
    linkedSkills: async () => linkedSkills,
    instructions,
    toolServers: async () => tools,
    permissionMode: 'ask'
  } as never
  const part = await traexLaunchPart({
    resolveLaunchArgs: () => [],
    savedSessionReads: { hasProviderTurn: async () => false }
  })(basis, {
    sessionId: 'trae-bot',
    workspaceId: 'bot-workspace',
    hostId: 'local',
    agent: 'trae',
    providerHandle: null
  })

  expect(instructions).toHaveBeenCalledWith(expect.stringContaining('Review documentation'))
  expect(part.launch).toMatchObject({
    developerInstructions: 'Bot instructions',
    threadConfig: {
      'mcp_servers.docs.command': 'npx',
      'mcp_servers.docs.args': ['docs-mcp'],
      'mcp_servers.docs.env': { DOCS_TOKEN: 'token' }
    }
  })
  expect(part.env[BOT_TOOLS_TOKEN_ENV]).toBe('bot-token')
  expect(part.commandEnv).toEqual({})
})
