import { beforeEach, expect, it, vi } from 'vitest'

import { memoryWalletStore } from '../../routes/trade/nostr-p2p/__tests__/memoryWalletStore'
import {
  closingAssetUnits,
  closingSats,
  noticeClosedChannels,
  rememberClosing,
} from '../closingChannels'

const at = 1_000_000
beforeEach(() => {
  vi.stubGlobal('localStorage', memoryWalletStore())
})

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

const channel = (id: string, more: object = {}) => ({
  asset_id: 'rgb:usdt',
  asset_local_amount: 9,
  channel_id: id,
  local_balance_sat: 1000,
  status: 'Opened',
  ...more,
})

it('notices a channel the other node closed, once', () => {
  expect(noticeClosedChannels('a', 'node', [channel('one')], at)).toBe(0)
  expect(noticeClosedChannels('a', 'node', [], at + 30)).toBe(1)
  expect(noticeClosedChannels('a', 'node', [], at + 60)).toBe(0)
  expect(closingSats('a', [], at + 60)).toBe(1000)
  expect(closingAssetUnits('a', 'rgb:usdt', [], at + 60)).toBe(9)
  // Already back when the app is opened again.
  const swept = {
    confirmation_time: { timestamp: at + 40 },
    received: 900,
    sent: 0,
  }
  expect(closingSats('a', [swept], at + 60)).toBe(0)
})

it('does not take other cases for a closed channel', () => {
  noticeClosedChannels('a', 'node', [channel('one')], at)
  // Another node, as after switching wallet.
  expect(noticeClosedChannels('b', 'other', [], at + 30)).toBe(0)
  // Closed from this app, which already keeps the amounts.
  rememberClosing({ account: 'a', at, channelId: 'one', sats: 1000 })
  expect(noticeClosedChannels('a', 'node', [], at + 30)).toBe(0)
  expect(closingSats('a', [], at + 60)).toBe(1000)
  // Never opened, or empty.
  const none = { asset_local_amount: 0, local_balance_sat: 0 }
  noticeClosedChannels(
    'a',
    'node',
    [channel('two', { status: 'Opening' }), channel('three', none)],
    at + 60
  )
  expect(noticeClosedChannels('a', 'node', [], at + 90)).toBe(0)
})

it('leaves a closing channel to the list while the node still has it', () => {
  rememberClosing({ account: 'a', at, channelId: 'one', sats: 1000 })
  expect(closingSats('a', [], at + 5, [channel('one')])).toBe(0)
  expect(closingSats('a', [], at + 60, [])).toBe(1000)
})
