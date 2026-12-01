import { expect, it } from 'vitest'
import { botToolsThreadConfig } from './bot-tools-thread-config'

it('maps command and HTTP servers into additive thread config', () => {
  expect(
    botToolsThreadConfig([
      {
        name: 'docs',
        command: 'npx',
        args: ['docs-mcp'],
        env: { DOCS_TOKEN: 'token' }
      },
      {
        name: 'issues',
        url: 'https://mcp.example.com',
        transport: 'http',
        headers: { authorization: 'Bearer token' }
      }
    ])
  ).toEqual({
    'mcp_servers.docs.command': 'npx',
    'mcp_servers.docs.args': ['docs-mcp'],
    'mcp_servers.docs.env': { DOCS_TOKEN: 'token' },
    'mcp_servers.issues.url': 'https://mcp.example.com',
    'mcp_servers.issues.http_headers': { authorization: 'Bearer token' }
  })
})
