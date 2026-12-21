import type { AgentSessionLaunchAccountProof } from '../runtime/agent-session/ownership/agent-session-owner-proof'
import type { AgentSessionAccountHome } from '../../shared/agent-session/lifecycle/accounts/agent-session-account-home'

/** Trae CLI runs on the record's legacy account home, so the proof names it as an unknown route. */
export function traexLaunchAccount(launch?: {
  accountHome?: AgentSessionAccountHome
}): AgentSessionLaunchAccountProof {
  const accountHome = launch?.accountHome
  return accountHome ? { kind: 'fresh', route: 'unknown', accountHome } : { kind: 'untracked' }
}
