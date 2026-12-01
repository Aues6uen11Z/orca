import { buildPluginWorkerEnv } from '../plugins/workers/parent-process/plugin-worker-env'

const GO_ENVIRONMENT_KEYS = [
  'GOROOT',
  'GOPATH',
  'GOBIN',
  'GOMODCACHE',
  'GOCACHE',
  'GO111MODULE',
  'GOEXPERIMENT',
  'GOINSECURE',
  'GOVCS',
  'GOENV',
  'GOWORK',
  'GOPROXY',
  'GOPRIVATE',
  'GONOPROXY',
  'GONOSUMDB',
  'GOSUMDB',
  'GOTOOLCHAIN',
  'GOFLAGS',
  'GOOS',
  'GOARCH',
  'CGO_ENABLED',
  'CC',
  'CXX',
  'PKG_CONFIG',
  'CGO_CFLAGS',
  'CGO_CPPFLAGS',
  'CGO_CXXFLAGS',
  'CGO_LDFLAGS',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'NO_PROXY'
] as const

export function goLanguageNavigationEnvironment(
  source: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform
): Record<string, string> {
  const env = buildPluginWorkerEnv(source, platform)
  for (const name of GO_ENVIRONMENT_KEYS) {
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
