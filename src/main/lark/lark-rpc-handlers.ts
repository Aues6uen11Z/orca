import type {
  ConnectorLarkDiagnosticsResult,
  ConnectorLarkResult
} from '../../shared/connector-bot-lark-contract'
import { buildLarkDiagnosticsBundle } from './lark-diagnostics'
import type { LarkHostService } from './lark-host-service'

export async function authorizeLarkCliResult(
  host: LarkHostService,
  appId: string
): Promise<ConnectorLarkResult<{ sent: boolean }>> {
  const sent = await host.authorizeLarkCli(appId)
  return sent ? { ok: true, value: { sent: true } } : { ok: false, error: 'lark_cli_unavailable' }
}

export async function larkDiagnosticsResult(
  host: LarkHostService,
  appId: string
): Promise<ConnectorLarkResult<ConnectorLarkDiagnosticsResult>> {
  const app = (await host.listAppStates()).find((entry) => entry.appId === appId)
  if (!app) {
    return { ok: false, error: 'app_not_found' }
  }
  return {
    ok: true,
    value: {
      json: JSON.stringify(
        buildLarkDiagnosticsBundle({
          region: app.region,
          appId: app.appId,
          wsState: app.wsState,
          wsHistory: app.wsHistory,
          apiErrors: app.apiErrors,
          groupMsgStatus: app.groupMsgStatus
        }),
        null,
        2
      )
    }
  }
}
