import { expect, it, vi } from 'vitest'
import type { LarkAppCredential } from './lark-credential-store'
import {
  ensureLarkCliProfile,
  requestLarkCliUserAuthorization
} from '../../shared/lark/lark-cli-profile'
import { LarkCliProfiles } from './lark-cli-profiles'
import type { LarkRestClient } from './lark-rest-client'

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

it('sends an authorization link on connect when the existing profile is unauthorized, but not when authorized', async () => {
  const app: LarkAppCredential = {
    appId: 'cli_bot',
    appSecret: 'fixture-secret',
    region: 'feishu',
    botId: 'bot-scout',
    ownerOpenId: 'ou_owner',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
  const make = () => {
    const sendMessage = vi.fn(async () => ({ messageId: 'om_1' }))
    const profiles = new LarkCliProfiles({
      getApp: async (appId) => (appId === app.appId ? app : null),
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements the only LarkRestClient method used here
      getClient: () => ({ sendMessage }) as unknown as LarkRestClient,
      getBots: () => []
    })
    return { sendMessage, profiles }
  }

  cli.userAvailable = false
  const unauthorized = make()
  await unauthorized.profiles.provision(app.appId, app.appSecret)
  await vi.waitFor(() =>
    expect(
      unauthorized.sendMessage.mock.calls.some((call) =>
        JSON.stringify(call).includes('https://example.com/authorize')
      )
    ).toBe(true)
  )

  cli.userAvailable = true
  const authorized = make()
  await authorized.profiles.provision(app.appId, app.appSecret)
  await new Promise<void>((resolve) => setImmediate(resolve))
  expect(authorized.sendMessage).not.toHaveBeenCalled()
})
