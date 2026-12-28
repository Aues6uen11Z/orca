import { randomUUID } from 'node:crypto'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '#shared/app-lifecycle/app-environment'
import { AGENT_SESSION_CALLER_FILE_ENV } from '#shared/agent-session/lifecycle/launch/agent-session-caller-file'
import { quotePosixShell } from '#shared/shell/launch/shell-argument-quoting'
import { quotePowerShellLiteral } from '#shared/shell/launch/powershell-native-argument'
import { thisAppOrcaCliLauncher } from '../cli/launchers/this-app-orca-cli-launcher'
import { nativeChatScratchFolderName } from '../native-chat/conversation-files/native-chat-scratch-folder'

export async function createDoubaoCliCaller(
  folder: string,
  caller: Readonly<Record<string, string>>
): Promise<{ invocation: string; release: () => Promise<void> }> {
  const userDataPath = getAppEnvironment().getPath('userData')
  const command = thisAppOrcaCliLauncher(userDataPath)
  if (!command) {
    throw new Error('This Orca runtime has no CLI launcher for Doubao tools')
  }
  const path = join(folder, 'caller.json')
  const temporary = join(folder, `${randomUUID()}.tmp`)
  const env: NodeJS.ProcessEnv = {
    ...caller,
    ORCA_USER_DATA_PATH: userDataPath,
    ORCA_CLI_COMMAND: command
  }
  const values = Object.fromEntries(
    AGENT_SESSION_CALLER_FILE_ENV.flatMap((key) =>
      env[key] === undefined ? [] : [[key, env[key]]]
    )
  )
  await mkdir(folder, { recursive: true, mode: 0o700 })
  await writeFile(temporary, JSON.stringify({ version: 1, env: values }), { mode: 0o600 })
  await rename(temporary, path)
  const invocation =
    process.platform === 'win32'
      ? `& ${quotePowerShellLiteral(command)} --caller-file ${quotePowerShellLiteral(path)}`
      : `${quotePosixShell(command)} --caller-file ${quotePosixShell(path)}`
  return { invocation, release: () => rm(folder, { recursive: true, force: true }) }
}

export function doubaoTerminalCallerFolder(handle: string): string {
  return join(
    getAppEnvironment().getPath('userData'),
    'doubao-cli-callers',
    nativeChatScratchFolderName(handle)
  )
}
