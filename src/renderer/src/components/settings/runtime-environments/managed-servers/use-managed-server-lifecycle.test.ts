// @vitest-environment happy-dom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ManagedOrcadPreloadApi } from '../../../../../../preload/api/runtime/managed-orcad-api'
import type { OrcadManagedRuntimeStatus } from '../../../../../../shared/remote-runtime/orcad-lifecycle/orcad-managed-runtime'
import { useManagedServerLifecycle } from './use-managed-server-lifecycle'

vi.mock('sonner', () => ({ toast: { message: vi.fn(), error: vi.fn() } }))
vi.mock('@/store/use-app-store-keys', () => ({ useAppStoreKey: () => false }))

afterEach(cleanup)

const status: OrcadManagedRuntimeStatus = {
  environmentId: 'env-1',
  sshTargetId: 'ssh-1',
  activeVersion: 'build-a',
  previousVersion: null,
  activatedAt: null,
  rollbackAvailable: false,
  recovery: null,
  terminals: {
    liveSessions: 1,
    startedSinceActivation: 0,
    daemonProtocolVersion: 1,
    chatSessions: 1,
    answered: true
  },
  migration: null,
  deferredUpdate: null,
  activeAppVersion: '1.0.0',
  availableUpdate: 'build-b'
}

describe('useManagedServerLifecycle Update anyway', () => {
  it('forwards the chats confirmation when Update anyway passes running chats', async () => {
    const getStatus = vi.fn(async () => status)
    const update = vi
      .fn()
      .mockResolvedValueOnce({
        outcome: 'deferred',
        candidateVersion: 'build-b',
        code: 'orcad_update_chats_running',
        reason: 'chats running',
        forceable: true,
        liveTerminals: 0
      })
      .mockResolvedValueOnce({ outcome: 'updated', environment: {}, activeVersion: 'build-b' })
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the hook only calls getStatus and update in this test.
    const api = { getStatus, update } as unknown as ManagedOrcadPreloadApi
    const { result } = renderHook(() =>
      useManagedServerLifecycle({ api, environment: { id: 'env-1' }, onChanged: vi.fn() })
    )
    await waitFor(() => expect(result.current.status).toEqual(status))

    await act(async () => {
      await result.current.run('update')
    })
    await waitFor(() =>
      expect(result.current.confirmingForceUpdate).toEqual({
        incumbentVersion: 'build-a',
        chats: true
      })
    )

    await act(async () => {
      await result.current.run('forceUpdate')
    })
    expect(update).toHaveBeenLastCalledWith({
      selector: 'env-1',
      pastLiveTerminals: { incumbentVersion: 'build-a', chats: true }
    })
  })
})
