import { expect, it } from 'vitest'
import { goLanguageNavigationEnvironment } from './go-language-navigation-environment'

it('retains Go resolution settings while excluding unrelated credentials', () => {
  const env = goLanguageNavigationEnvironment(
    {
      PATH: '/usr/local/go/bin:/usr/bin',
      GOPRIVATE: 'example.com/private/*',
      GOPROXY: 'https://proxy.example.com',
      GOTOOLCHAIN: 'local',
      GOMODCACHE: '/var/cache/go-mod',
      GO111MODULE: 'off',
      AWS_SECRET_ACCESS_KEY: 'do-not-forward',
      GITHUB_TOKEN: 'do-not-forward'
    },
    'linux'
  )
  expect(env.GOPRIVATE).toBe('example.com/private/*')
  expect(env.GOPROXY).toBe('https://proxy.example.com')
  expect(env.GOTOOLCHAIN).toBe('local')
  expect(env.GOMODCACHE).toBe('/var/cache/go-mod')
  expect(env.GO111MODULE).toBe('off')
  expect(env.AWS_SECRET_ACCESS_KEY).toBeUndefined()
  expect(env.GITHUB_TOKEN).toBeUndefined()
  expect(
    goLanguageNavigationEnvironment({ GoPath: 'C:\\Go', Github_Token: 'do-not-forward' }, 'win32')
      .GOPATH
  ).toBe('C:\\Go')
})
