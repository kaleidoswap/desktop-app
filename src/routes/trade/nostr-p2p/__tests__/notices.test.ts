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

  it.each([
    ['the order changes first', 'matching', undefined],
    ['the trade shows up first', 'open', 'negotiating'],
  ] as const)('announces a taken offer once when %s', (_, state, status) => {
    const same = (s: 'negotiating' | 'broadcast') =>
      trade({ id: 'o1', status: s })
    let snap = makerNotices(null, [], [order('open')]).next
    const seen: string[] = []
    const poll = (trades: Trade[], orders: Order[]) => {
      const r = makerNotices(snap, trades, orders)
      snap = r.next
      seen.push(...r.events.map((e) => e.kind))
    }
    poll(status ? [same(status)] : [], [order(state)])
    poll([same('negotiating')], [order('matching')])
    poll([same('broadcast')], [])
    expect(seen).toEqual(['started'])
  })

  it('does not announce a trade that was already running at the first poll', () => {
    const first = makerNotices(null, [trade({ id: 'o1' })], [order('open')])
    const next = makerNotices(
      first.next,
      [trade({ id: 'o1', status: 'broadcast' })],
      [order('matching')]
    )
    expect(next.events).toEqual([])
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
