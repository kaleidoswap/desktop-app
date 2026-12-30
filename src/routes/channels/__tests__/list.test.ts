import { expect, it } from 'vitest'

import type { Channel } from '../../../slices/nodeApi/nodeApi.slice'
import { type ChannelFilter, type ChannelSort, listedChannels } from '../list'

const channel = (extra: Partial<Channel>) => extra as Channel
const channels = [
  channel({
    capacity_sat: 100,
    channel_id: 'even',
    inbound_balance_msat: 50,
    is_usable: true,
    outbound_balance_msat: 50,
    public: true,
  }),
  channel({
    capacity_sat: 300,
    channel_id: 'mostly-ours',
    inbound_balance_msat: 10,
    is_usable: false,
    outbound_balance_msat: 290,
    public: false,
  }),
  channel({
    asset_id: 'rgb:usdt',
    asset_local_amount: 60,
    asset_remote_amount: 40,
    capacity_sat: 200,
    channel_id: 'usdt',
    inbound_balance_msat: 0,
    is_usable: true,
    outbound_balance_msat: 200,
  }),
]
const ids = (filter: ChannelFilter, sort: ChannelSort = 'capacityHighToLow') =>
  listedChannels(channels, filter, sort).map((item) => item.channel_id)

it('filters channels', () => {
  expect(ids('all')).toHaveLength(3)
  expect(ids('bitcoin')).toEqual(['mostly-ours', 'even'])
  expect(ids('assets')).toEqual(['usdt'])
  expect(ids('attention')).toEqual(['mostly-ours'])
  expect(ids('private')).toEqual(['mostly-ours'])
})

it('sorts channels, judging an asset channel by its asset balance', () => {
  expect(ids('all', 'capacityLowToHigh')).toEqual([
    'even',
    'usdt',
    'mostly-ours',
  ])
  expect(ids('all', 'inboundHighToLow')[0]).toBe('even')
  expect(ids('all', 'outboundHighToLow')[0]).toBe('mostly-ours')
  expect(ids('all', 'mostBalanced')).toEqual(['even', 'usdt', 'mostly-ours'])
})
