import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import { isTransferOpen, useTransferSync } from '../useTransferSync'

const mocks = vi.hoisted(() => ({
  assets: vi.fn(),
  refresh: vi.fn(),
  rows: [] as object[],
}))
const list = vi.hoisted(() =>
  vi.fn(() => ({ unwrap: async () => ({ transfers: mocks.rows }) }))
)
const refresh = vi.hoisted(() =>
  vi.fn(() => ({ unwrap: async () => mocks.refresh() }))
)
vi.mock('../../slices/nodeApi/nodeApi.slice', () => ({
  nodeApi: {
    endpoints: {
      listAssets: { useLazyQuery: () => [mocks.assets] },
      listTransfers: { useLazyQuery: () => [list] },
    },
    useRefreshMutation: () => [refresh],
  },
}))

beforeEach(() => vi.clearAllMocks())

it('asks the node to refresh while a sent asset is still moving', async () => {
  mocks.rows = [{ kind: 'Send', status: 'WaitingCounterparty' }]
  renderHook(() => useTransferSync(true))
  await waitFor(() => expect(mocks.assets).toHaveBeenCalledOnce())
  expect(mocks.refresh).toHaveBeenCalledOnce()
})

it('leaves the node alone when nothing is moving or it is offline', async () => {
  mocks.rows = [{ kind: 'Send', status: 'Settled' }]
  renderHook(() => useTransferSync(true))
  await waitFor(() => expect(list).toHaveBeenCalledOnce())
  renderHook(() => useTransferSync(false))
  expect(list).toHaveBeenCalledOnce()
  expect(refresh).not.toHaveBeenCalled()
})

it('forgets a request nobody paid in time, not a payment on its way', () => {
  const old = { expiration_timestamp: 10 }
  expect(isTransferOpen({ ...old, status: 'WaitingCounterparty' }, 20)).toBe(
    false
  )
  expect(isTransferOpen({ ...old, status: 'WaitingConfirmations' }, 20)).toBe(
    true
  )
})
