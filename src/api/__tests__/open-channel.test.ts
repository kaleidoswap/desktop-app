import { expect, it, vi } from 'vitest'

import { NodeApiWrapper } from '../node-api-wrapper'

it('gives bitcoin to the peer only when an asset channel needs it', async () => {
  const openChannel = vi.fn().mockResolvedValue({})
  const node = new NodeApiWrapper({ openChannel } as never)
  const channel = { capacity_sat: 100_000, peer_pubkey_and_opt_addr: '02aa' }
  await node.openChannel(channel)
  await node.openChannel({ ...channel, asset_amount: 5, asset_id: 'rgb:a' })
  expect(openChannel.mock.calls.map(([body]) => body.push_msat)).toEqual([
    0, 3_100_000,
  ])
})
