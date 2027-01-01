import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { closingSats } from '../../helpers/closingChannels'
import { memoryWalletStore } from '../../routes/trade/nostr-p2p/__tests__/memoryWalletStore'
import { useClosedChannels } from '../useClosedChannels'

const mocks = vi.hoisted(() => ({
  channels: vi.fn(),
  info: vi.fn(),
  toast: vi.fn(),
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('react-toastify', () => ({ toast: { info: mocks.toast } }))
vi.mock('../../app/store/hooks', () => ({
  useAppSelector: (select: (state: object) => unknown) =>
    select({ nodeSettings: { data: { name: 'me' } } }),
}))
vi.mock('../../slices/nodeApi/nodeApi.slice', () => {
  const info = () => ({ unwrap: mocks.info })
  const channels = () => ({ unwrap: mocks.channels })
  return {
    nodeApi: {
      endpoints: {
        connectedNodeChannels: { useLazyQuery: () => [channels] },
        connectedNodeInfo: { useLazyQuery: () => [info] },
      },
    },
  }
})

const account = JSON.stringify([undefined, 'me', undefined])
const open = {
  channel_id: 'one',
  local_balance_sat: 500,
  status: 'Opened',
}
const run = async () => {
  const calls = mocks.info.mock.calls.length
  const view = renderHook(() => useClosedChannels(true))
  await waitFor(() => expect(mocks.info.mock.calls.length).toBe(calls + 1))
  await new Promise((resolve) => setTimeout(resolve, 10))
  view.unmount()
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryWalletStore())
  vi.clearAllMocks()
  mocks.info.mockResolvedValue({ pubkey: 'node' })
})
afterEach(cleanup)

it('tells the user and keeps the funds when a channel is gone after a restart', async () => {
  mocks.channels.mockResolvedValueOnce({ channels: [open] })
  await run()
  expect(mocks.toast).not.toHaveBeenCalled()
  mocks.channels.mockResolvedValueOnce({ channels: [] })
  await run()
  expect(mocks.toast).toHaveBeenCalledOnce()
  expect(closingSats(account, [])).toBe(500)
})

it('takes no error for a closed channel', async () => {
  mocks.channels.mockResolvedValueOnce({ channels: [open] })
  await run()
  mocks.channels.mockRejectedValueOnce(new Error('locked'))
  await run()
  expect(mocks.toast).not.toHaveBeenCalled()
  expect(closingSats(account, [])).toBe(0)
})
