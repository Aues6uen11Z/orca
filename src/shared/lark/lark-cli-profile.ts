import { runProcess } from '@orca/process-host'
import { z } from 'zod'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'

const COMMAND = process.platform === 'win32' ? 'lark-cli.cmd' : 'lark-cli'
export const LARK_CLI_PROFILE_ENV = 'LARKSUITE_CLI_PROFILE'

type Answer = { secret?: string; profile?: string; timeoutMs?: number }

async function larkCli(args: readonly string[], options: Answer = {}): Promise<string | null> {
  try {
    const result = await runProcess({
      program: COMMAND,
      args,
      env: {
        ...process.env,
        LARKSUITE_CLI_NO_UPDATE_NOTIFIER: '1',
        LARKSUITE_CLI_NO_SKILLS_NOTIFIER: '1',
        ...(options.profile ? { [LARK_CLI_PROFILE_ENV]: options.profile } : {})
      },
      input: `${options.secret ?? ''}\n`,
      timeoutMs: options.timeoutMs ?? 60_000
    })
    return result.code === 0 && !result.timedOut ? result.stdout : null
  } catch {
    return null
  }
}

const profiles = lazyZodSchema(() =>
  z.array(z.object({ name: z.string(), appId: z.string(), active: z.boolean().optional() }))
)
const userStatus = lazyZodSchema(() =>
  z.object({
    identities: z
      .object({ user: z.object({ available: z.boolean().optional() }).optional() })
      .optional()
  })
)
const authorization = lazyZodSchema(() =>
  z.object({
    device_code: z.string().min(1),
    verification_url: z.string().url(),
    expires_in: z.number().positive()
  })
)

function parsed<T>(
  schema: { safeParse(value: unknown): { success: boolean; data?: T } },
  text: string | null
): T | null {
  if (text === null) {
    return null
  }
  try {
    const result = schema.safeParse(JSON.parse(text))
    return result.success ? (result.data ?? null) : null
  } catch {
    return null
  }
}

export type LarkCliProfile = { name: string; created: boolean }

export async function ensureLarkCliProfile(
  appId: string,
  appSecret: string
): Promise<LarkCliProfile | null> {
  const existing = parsed(profiles, await larkCli(['profile', 'list']))?.find(
    (profile) => profile.appId === appId
  )
  if (existing) {
    return { name: existing.name, created: false }
  }
  const added = await larkCli(
    [
      'profile',
      'add',
      '--name',
      appId,
      '--app-id',
      appId,
      '--app-secret-stdin',
      '--brand',
      'feishu'
    ],
    { secret: appSecret }
  )
  return added === null ? null : { name: appId, created: true }
}

export async function larkCliUserAuthorized(profile: string): Promise<boolean | null> {
  const status = parsed(userStatus, await larkCli(['auth', 'status', '--json'], { profile }))
  return status?.identities?.user ? status.identities.user.available === true : null
}

export async function requestLarkCliUserAuthorization(
  profile: string
): Promise<{ url: string; authorized: Promise<boolean> } | null> {
  const started = parsed(
    authorization,
    await larkCli(['auth', 'login', '--no-wait', '--json'], { profile })
  )
  if (!started) {
    return null
  }
  const authorized = larkCli(['auth', 'login', '--device-code', started.device_code, '--json'], {
    profile,
    timeoutMs: (started.expires_in + 30) * 1000
  }).then(async () => (await larkCliUserAuthorized(profile)) === true)
  return { url: started.verification_url, authorized }
}

export function larkCliInstructions(profile: string): string {
  return `lark-cli on this host is bound to this bot's own Feishu app (profile ${profile}): run \`lark-cli …\` to act in Feishu as the bot, adding \`--as bot\` where a command asks for the identity. \`--as user\` acts as the owner once they authorized the profile.`
}
