import { expect, it } from 'vitest'
import { AcpStructuredOptions } from './acp-structured-options'

it('reads the enforced permission from an ID-only selector', () => {
  const options = new AcpStructuredOptions({
    permissionConfig: { category: 'permissions', defaultId: '_permissions' }
  })
  options.adoptSession({
    configOptions: [
      {
        type: 'select',
        id: '_permissions',
        name: 'Permissions',
        currentValue: 'always_allow',
        options: [{ value: 'always_allow', name: 'Allow all' }]
      }
    ]
  })
  expect(options.permissionConfigId()).toBe('_permissions')
  expect(options.reportedPermissionMode({ ask: 'ask_always', 'full-access': 'always_allow' })).toBe(
    'full-access'
  )
})
