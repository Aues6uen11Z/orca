import { release } from 'node:os'
import { basename, dirname, extname } from 'node:path'
import type { ComputerUsePermissionStatusResult } from '../../../shared/computer/computer-use-permissions-types'

export function nextPermissionStep(
  permissions: ComputerUsePermissionStatusResult['permissions'],
  helperAppPath: string
): string | null {
  const missing = permissions.find((permission) => permission.status !== 'granted')
  if (!missing) {
    return null
  }
  const target =
    missing.id === 'screenshots'
      ? basename(screenCaptureAppPath(helperAppPath), '.app')
      : 'Orca Computer Use'
  return `Grant ${missing.id === 'accessibility' ? 'Accessibility' : 'Screen Recording'} to ${target}, then retry get-app-state.`
}

export function screenCaptureAppPath(helperAppPath: string): string {
  const containingApp = dirname(dirname(dirname(helperAppPath)))
  return process.platform === 'darwin' &&
    Number.parseInt(release(), 10) >= 25 &&
    extname(containingApp) === '.app'
    ? containingApp
    : helperAppPath
}
