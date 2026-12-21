import { describe, expect, it } from 'vitest'
import type { OrcadTerminalCensus } from '../../../shared/remote-runtime/orcad-lifecycle/orcad-terminal-census'
import { orcadPastLiveTerminalsPayload } from '../../../shared/remote-runtime/orcad-lifecycle/orcad-managed-runtime'
import { emptyOrcadActivationRecord } from '../activation/orcad-activation-record'
import { CURRENT_ORCAD_DAEMON_PROTOCOL } from '../activation/orcad-daemon-protocol-crossing'
import { planOrcadUpdate } from '../activation/orcad-update-plan'
import { managedOrcadUpdateForce } from './orcad-managed-update-decision'
import { isForceableOrcadDeferral } from './orcad-managed-runtime-context'

// What a released orcad answers when its daemon never started: no session or in-process count.
const OLDER_SERVER_UNCOUNTED: OrcadTerminalCensus = {
  liveSessions: null,
  startedSinceActivation: null,
  daemonProtocolVersion: null,
  answered: true
}

function planWith(force: ReturnType<typeof managedOrcadUpdateForce>) {
  return planOrcadUpdate({
    record: { ...emptyOrcadActivationRecord(), active: 'v1' },
    candidateVersion: 'v2',
    census: OLDER_SERVER_UNCOUNTED,
    candidateDaemonProtocol: CURRENT_ORCAD_DAEMON_PROTOCOL,
    // The candidate proved no daemon alive: the only terminals left run inside orcad.
    hostDaemonProtocols: [],
    force
  })
}

describe('managedOrcadUpdateForce', () => {
  it('keeps a bare force (CLI --force) deferring over an uncounted census', () => {
    const force = managedOrcadUpdateForce({ force: true })
    expect(force).toBe('live-terminals')
    expect(planWith(force)).toMatchObject({ action: 'defer', forceable: true })
  })

  it('lets a confirmed force (CLI --force --yes) pass once no daemon is alive', () => {
    const force = managedOrcadUpdateForce({ force: true, endInProcessTerminals: true })
    expect(force).toBe(true)
    expect(planWith(force)).toMatchObject({ action: 'proceed', preservesLiveDaemon: false })
  })

  it('ignores the confirmation without force', () => {
    expect(managedOrcadUpdateForce({ force: false, endInProcessTerminals: true })).toBe(false)
    expect(managedOrcadUpdateForce({ endInProcessTerminals: true })).toBeUndefined()
  })

  it('passes chats only once Update anyway accepted ending their turns, on the live daemon', () => {
    const force = managedOrcadUpdateForce({
      pastLiveTerminals: { incumbentVersion: 'v1', chats: true }
    })
    const census: OrcadTerminalCensus = {
      liveSessions: 2,
      startedSinceActivation: 0,
      daemonProtocolVersion: CURRENT_ORCAD_DAEMON_PROTOCOL.protocolVersion,
      inProcessSessions: 0,
      chatSessions: 2
    }
    const plan = (withForce: typeof force) =>
      planOrcadUpdate({
        record: { ...emptyOrcadActivationRecord(), active: 'v1' },
        candidateVersion: 'v2',
        census,
        candidateDaemonProtocol: CURRENT_ORCAD_DAEMON_PROTOCOL,
        ...(withForce === undefined ? {} : { force: withForce })
      })
    expect(force).toBe('live-chats')
    expect(plan(undefined)).toMatchObject({
      action: 'defer',
      code: 'orcad_update_chats_running',
      forceable: true
    })
    expect(plan(force)).toMatchObject({ action: 'proceed', preservesLiveDaemon: true })
    // The deferral a desktop reports must offer that confirmation, or the row shows none.
    expect(isForceableOrcadDeferral({ code: 'orcad_update_chats_running' })).toBe(true)
  })

  it('keeps the desktop Update anyway levels', () => {
    expect(
      managedOrcadUpdateForce({
        force: true,
        pastLiveTerminals: { incumbentVersion: 'v1', uncounted: true }
      })
    ).toBe(true)
    expect(managedOrcadUpdateForce({ pastLiveTerminals: { incumbentVersion: 'v1' } })).toBe(
      'live-terminals'
    )
  })
})

it('keeps chats consent in the Update anyway payload sent to the host', () => {
  expect(orcadPastLiveTerminalsPayload({ incumbentVersion: 'v1', chats: true })).toEqual({
    incumbentVersion: 'v1',
    chats: true
  })
  expect(
    orcadPastLiveTerminalsPayload({ incumbentVersion: 'v1', uncounted: true, chats: true })
  ).toEqual({ incumbentVersion: 'v1', uncounted: true, chats: true })
})
