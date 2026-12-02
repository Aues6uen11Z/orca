import { access } from 'node:fs/promises'
import { join } from 'node:path'

const VENV_DIRECTORIES = ['.venv', 'venv', 'env']

async function interpreter(venv: string, platform: NodeJS.Platform): Promise<string | undefined> {
  const python =
    platform === 'win32' ? join(venv, 'Scripts', 'python.exe') : join(venv, 'bin', 'python')
  try {
    await access(python)
    return python
  } catch {
    return undefined
  }
}

/** The interpreter Pyright should resolve imports against; a pyrightconfig.json in the root owns that choice itself. */
export async function pythonNavigationInterpreter(
  root: string,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform
): Promise<string | undefined> {
  try {
    await access(join(root, 'pyrightconfig.json'))
    return undefined
  } catch {
    // No project configuration; the common virtual environment layouts decide.
  }
  const activated = env.VIRTUAL_ENV ?? env.CONDA_PREFIX
  const candidates = [
    ...(activated ? [activated] : []),
    ...VENV_DIRECTORIES.map((dir) => join(root, dir))
  ]
  for (const venv of candidates) {
    const found = await interpreter(venv, platform)
    if (found) {
      return found
    }
  }
  return undefined
}
