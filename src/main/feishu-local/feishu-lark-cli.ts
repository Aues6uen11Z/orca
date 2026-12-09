import { runProcess } from '@orca/process-host'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'

const COMMAND = process.platform === 'win32' ? 'lark-cli.cmd' : 'lark-cli'
/** What a bot's owner may do with lark-cli once they authorize its profile. */
export const LARK_CLI_PROFILE_ENV = 'LARKSUITE_CLI_PROFILE'

type Answer = { secret?: string; profile?: string; timeoutMs?: number }

/** lark-cli's output, null when it is not installed here or did not exit with success. */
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
    // Not installed on this host, or it could not start.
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

/** A profile for the bot's own Feishu app, added once and never switched to, so the default
 *  profile stays as it was. Null when lark-cli is not installed on this host. */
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
  // lark-cli reports the addition on stderr, so success is its exit status alone.
  return added === null ? null : { name: appId, created: true }
}

/** Whether the profile's user authorized it; null when lark-cli could not say. */
export async function larkCliUserAuthorized(profile: string): Promise<boolean | null> {
  const status = parsed(userStatus, await larkCli(['auth', 'status', '--json'], { profile }))
  return status?.identities?.user ? status.identities.user.available === true : null
}

/** Asks the user to authorize the profile: the link they open, and whether they did before it
 *  expired. Null when lark-cli would not start the request. */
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
  // The polling command's own output does not say plainly whether it succeeded; the profile does.
  const authorized = larkCli(['auth', 'login', '--device-code', started.device_code, '--json'], {
    profile,
    timeoutMs: (started.expires_in + 30) * 1000
  }).then(async () => (await larkCliUserAuthorized(profile)) === true)
  return { url: started.verification_url, authorized }
}

/** What the binding needs of a Feishu connection: whose owner authorizes, and a way to message them. */
export type FeishuLarkCliConnection = {
  binding: { owner: string | null }
  post(target: string, text: string, postId: string): Promise<unknown>
}

/** The lark-cli profile of a bot's own Feishu app, and the owner's authorization of it. */
export class FeishuLarkCliBinding {
  private profile: string | null = null
  private asking = false
  private askOnce: (() => Promise<void>) | null = null

  constructor(private readonly connection: FeishuLarkCliConnection) {}

  /** The profile the bot's sessions select through the environment; null until lark-cli has one. */
  sessionProfile(): string | null {
    return this.profile
  }

  /** Gives the bot its profile; a profile made here asks its owner to authorize it right away. */
  async provision(appId: string, appSecret: string | null): Promise<void> {
    const profile = appSecret ? await ensureLarkCliProfile(appId, appSecret) : null
    this.profile = profile?.name ?? null
    if (profile?.created) {
      this.askOnce = () => this.askForAuthorization(profile.name)
    }
  }

  /** Asks the owner to authorize the profile again; false when this host has none for the bot. */
  requestAuthorization(): boolean {
    if (!this.profile) {
      return false
    }
    this.askOnce = () => this.askForAuthorization(this.profile!)
    void this.ask()
    return true
  }

  /** Asks when the owner is known and Feishu is listening; each call is one more chance for a
   *  request that is waiting for either, or that failed to send. */
  async ask(): Promise<void> {
    if (!this.askOnce || this.asking || !this.connection.binding.owner) {
      return
    }
    this.asking = true
    try {
      await this.askOnce()
      this.askOnce = null
    } catch (error) {
      console.warn('[feishu] lark-cli:', error)
    } finally {
      this.asking = false
    }
  }

  private async askForAuthorization(profile: string): Promise<void> {
    const state = await larkCliUserAuthorized(profile)
    if (state === true) {
      await this.connection.post(
        'me',
        'lark-cli 身份已经获得你的授权，无需重复授权。',
        `lark-cli-already-authorized:${Date.now()}`
      )
      return
    }
    if (state !== false) {
      return
    }
    const request = await requestLarkCliUserAuthorization(profile)
    if (!request) {
      console.warn('[feishu] lark-cli would not start an authorization request')
      return
    }
    // Feishu drops a repeated uuid within an hour, so each request is its own message.
    const id = `lark-cli-authorize:${Date.now()}`
    const link = `已为这个机器人创建 lark-cli 身份。请打开下面的链接，授权它以你的身份使用飞书（10 分钟内有效）：\n\n${request.url}`
    await this.connection.post('me', link, id)
    console.info('[feishu] lark-cli authorization link sent to the owner')
    const authorized = await request.authorized
    await this.connection.post(
      'me',
      authorized
        ? 'lark-cli 授权完成。机器人现在可以用 `--as user` 访问你有权限的资源。'
        : 'lark-cli 授权链接已过期，未完成授权。回复 /lark-login 可以重新获取。',
      `${id}:${authorized ? 'done' : 'expired'}`
    )
  }
}
