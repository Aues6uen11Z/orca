import { expect, it, vi } from 'vitest'
import { ensureLarkCliProfile, requestLarkCliUserAuthorization } from './feishu-lark-cli'

const cli = vi.hoisted(() => ({ userAvailable: false }))

vi.mock('@orca/process-host', () => ({
  runProcess: async ({ args, env }: { args: string[]; env: Record<string, string> }) => {
    const success = (body: unknown) => ({ code: 0, timedOut: false, stdout: JSON.stringify(body) })
    if (args[0] === 'profile' && args[1] === 'list') {
      return success([
        { name: 'owner-default', appId: 'cli_owner', active: true },
        { name: 'bot-profile', appId: 'cli_bot' }
      ])
    }
    if (args.includes('--no-wait')) {
      return success({
        device_code: 'fixture-device',
        verification_url: 'https://example.com/authorize',
        expires_in: 60
      })
    }
    if (args.includes('--device-code')) {
      return success({})
    }
    if (args[0] === 'auth' && args[1] === 'status') {
      const bot = env.LARKSUITE_CLI_PROFILE === 'bot-profile'
      return success({ identities: { user: { available: bot ? cli.userAvailable : true } } })
    }
    throw new Error('Unexpected lark-cli command')
  }
}))

it('checks authorization on the bound bot profile even when the owner’s default is signed in', async () => {
  const profile = await ensureLarkCliProfile('cli_bot', 'fixture-secret')
  expect(profile).toEqual({ name: 'bot-profile', created: false })
  const first = await requestLarkCliUserAuthorization(profile!.name)
  expect(first?.url).toBe('https://example.com/authorize')
  await expect(first?.authorized).resolves.toBe(false)

  cli.userAvailable = true
  const second = await requestLarkCliUserAuthorization(profile!.name)
  await expect(second?.authorized).resolves.toBe(true)
})
