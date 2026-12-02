import { buildPluginWorkerEnv } from '../plugins/workers/parent-process/plugin-worker-env'

const PYTHON_ENVIRONMENT_KEYS = [
  'VIRTUAL_ENV',
  'CONDA_PREFIX',
  'PYTHONPATH',
  'PYTHONHOME',
  'PYTHONDONTWRITEBYTECODE',
  'PYTHONUTF8',
  'PYTHONIOENCODING',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'NO_PROXY'
] as const

export function pythonLanguageNavigationEnvironment(
  source: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform
): Record<string, string> {
  const env = buildPluginWorkerEnv(source, platform)
  for (const name of PYTHON_ENVIRONMENT_KEYS) {
    const value =
      platform === 'win32'
        ? Object.entries(source).find(([key]) => key.toUpperCase() === name)?.[1]
        : source[name]
    if (value !== undefined) {
      env[name] = value
    }
  }
  return env
}
