import { expect, it } from 'vitest'
import { pluginLanguageServerContributionSchema } from './plugin-language-server-contribution'

it('admits gopls and pyright-langserver from the host without allowing another executable or a path override', () => {
  const server = { id: 'go', documents: { '.go': 'go' }, commandSource: 'host' }
  expect(
    pluginLanguageServerContributionSchema.safeParse({ ...server, command: 'gopls' }).success
  ).toBe(true)
  expect(
    pluginLanguageServerContributionSchema.safeParse({
      ...server,
      command: 'pyright-langserver',
      args: ['--stdio']
    }).success
  ).toBe(true)
  expect(
    pluginLanguageServerContributionSchema.safeParse({ ...server, command: 'bash' }).success
  ).toBe(false)
  expect(
    pluginLanguageServerContributionSchema.safeParse({ ...server, command: '/tmp/gopls' }).success
  ).toBe(false)
  expect(
    pluginLanguageServerContributionSchema.safeParse({ ...server, command: '../gopls' }).success
  ).toBe(false)
  expect(
    pluginLanguageServerContributionSchema.safeParse({
      id: 'typescript',
      documents: { '.ts': 'typescript' },
      command: 'bin/tsc'
    }).success
  ).toBe(true)
})
