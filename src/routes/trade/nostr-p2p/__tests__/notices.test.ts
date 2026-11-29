import { describe, expect, it } from 'vitest'

import type { Order, Trade } from '../api'
import { heldWithAssets, makerNotices } from '../notices'

const trade = (extra: Partial<Trade>): Trade => ({
  amount: 1,
  asset_id: 'rgb:demo',
  confirmations: 0,
  error: null,
  fee_sat: 1_000,
  id: 't1',
  network_fee_sat: 2_000,
  platform_fee_sat: 1_000,
  price_sat: 10_000,
  required: 1,
  rgb_output_sat: 1_000,
  role: 'maker',
  side: 'sell',
  status: 'negotiating',
  ticker: 'DEMO',
  ts: 1,
  txid: null,
  ...extra,
})

const order = (state: string): Order =>
  ({
    amount: 1,
    asset_id: 'rgb:demo',
    away: false,
    expiry: 0,
    impersonates: null,
    last_seen: 0,
    maker: 'me',
    mine: true,
    name: null,
    network_fee_sat: 0,
    order_id: 'o1',
    platform_fee_sat: 0,
    precision: 0,
    price_sat: 1,
    registry: null,
    rgb_output_sat: 0,
    side: 'sell',
    state,
    ticker: 'DEMO',
    unit_price: 1,
    verified: true,
  }) as Order

describe('maker notices', () => {
  it('stays quiet on the first snapshot, then announces a start and a settlement', () => {
    const first = makerNotices(null, [trade({})], [order('open')])
    expect(first.events).toEqual([])
    const started = makerNotices(
      first.next,
      [trade({ status: 'negotiating' })],
      [order('matching')]
    )
    expect(started.events).toEqual([{ id: 'o1', kind: 'started' }])
    const settled = makerNotices(
      started.next,
      [trade({ status: 'settled' })],
      [order('matching')]
    )
    expect(settled.events).toEqual([{ id: 't1', kind: 'settled' }])
  })
})

describe('heldWithAssets', () => {
  it('sums reported RGB output on settled buys and does not treat a missing split as zero', () => {
    const known = heldWithAssets([
      trade({ role: 'taker', side: 'buy', status: 'settled' }),
      trade({ id: 'sell', role: 'taker', side: 'sell', status: 'settled' }),
    ])
    expect(known).toEqual({ incomplete: false, sat: 1_000 })
    const legacy = heldWithAssets([
      trade({
        network_fee_sat: undefined,
        platform_fee_sat: undefined,
        rgb_output_sat: undefined,
        role: 'taker',
        side: 'buy',
        status: 'settled',
      }),
    ])
    expect(legacy).toEqual({ incomplete: true, sat: 0 })
  })
})
