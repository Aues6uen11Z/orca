import { mkdtemp, writeFile, chmod, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { applyAgentSessionCallerFile } from './agent-session-caller-file'

it('restores a private caller and rejects unsafe files without changing its identity', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-caller-file-'))
  try {
    const file = join(root, 'caller.json')
    const current = {
      ORCA_AGENT_SESSION_ID: 'current-chat',
      ORCA_STRUCTURED_SESSION: '1',
      ORCA_BOT_TOOLS_TOKEN: 'current bot\n"literal" $HOME',
      ORCA_USER_DATA_PATH: root
    }
    const env = {
      PATH: 'existing-path',
      ORCA_AGENT_SESSION_ID: 'old-chat',
      ORCA_TERMINAL_HANDLE: 'old-coordinator',
      ORCA_PANE_KEY: 'old-pane',
      ORCA_BOT_TOOLS_TOKEN: 'old-bot'
    }
    await writeFile(file, JSON.stringify({ version: 1, env: current }), { mode: 0o600 })
    await applyAgentSessionCallerFile(env, file)
    expect(env).toEqual({ PATH: 'existing-path', ...current })

    const unsafe = join(root, 'unsafe.json')
    await writeFile(unsafe, JSON.stringify({ version: 1, env: { ...current, PATH: 'injected' } }), {
      mode: 0o600
    })
    await expect(applyAgentSessionCallerFile(env, unsafe)).rejects.toMatchObject({
      code: 'invalid_argument'
    })
    expect(env).toEqual({ PATH: 'existing-path', ...current })

    if (process.platform !== 'win32') {
      await chmod(file, 0o644)
      await expect(applyAgentSessionCallerFile(env, file)).rejects.toMatchObject({
        code: 'invalid_argument'
      })
      await chmod(file, 0o600)
      const link = join(root, 'linked.json')
      await symlink(file, link)
      await expect(applyAgentSessionCallerFile(env, link)).rejects.toMatchObject({
        code: 'invalid_argument'
      })
      expect(env).toEqual({ PATH: 'existing-path', ...current })
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
