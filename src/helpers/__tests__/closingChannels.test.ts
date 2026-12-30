import { beforeEach, expect, it } from 'vitest'

import {
  closingAssetUnits,
  closingSats,
  rememberClosing,
} from '../closingChannels'

const at = 1_000_000
beforeEach(() => localStorage.clear())

it('counts a closed channel until its bitcoin is back on-chain', () => {
  rememberClosing({ account: 'a', at, channelId: 'one', sats: 280_956 })
  const old = { confirmation_time: { timestamp: at - 50 }, received: 280_000 }
  const spent = { confirmation_time: null, received: 200_000, sent: 300_000 }
  expect(closingSats('a', [old, spent], at + 60)).toBe(280_956)
  expect(closingSats('b', [], at + 60)).toBe(0)
  const swept = { confirmation_time: null, received: 279_430, sent: 0 }
  expect(closingSats('a', [old, spent, swept], at + 60)).toBe(0)
})

it('matches one arrival to one channel and forgets old ones', () => {
  rememberClosing({ account: 'a', at, channelId: 'one', sats: 100_000 })
  rememberClosing({ account: 'a', at, channelId: 'two', sats: 100_000 })
  const swept = { confirmation_time: null, received: 99_000, sent: 0 }
  expect(closingSats('a', [swept], at + 60)).toBe(100_000)
  expect(closingSats('a', [], at + 15 * 24 * 3600)).toBe(0)
})

it('counts the asset of a closed channel until the node lists it again', () => {
  rememberClosing({
    account: 'a',
    assetId: 'rgb:usdt',
    assetUnits: 14_500_000,
    at,
    channelId: 'one',
    sats: 0,
  })
  const back = {
    assignments: [{ type: 'Fungible', value: 14_500_000 }],
    created_at: at + 90_000,
    kind: 'ReceiveWitness',
    transport_endpoints: [],
  } as never
  const received = { ...(back as object), transport_endpoints: [{}] } as never
  const units = (id: string, list: never[]) =>
    closingAssetUnits('a', id, list, at + 90_060)
  expect(units('rgb:usdt', [received])).toBe(14_500_000)
  expect(units('rgb:other', [])).toBe(0)
  expect(units('rgb:usdt', [received, back])).toBe(0)
})
