import { describe, expect, it } from 'vitest'

import { TRADE_MARKET_MAKER_PATH } from '../../router/paths'
import { depositWatchStep } from '../deposits'
import { canReceiveLightning, inboundSats } from '../liquidity'
import { lspIsUnavailable, lspStatus } from '../lsp'
import {
  LOCAL_NODE_CREATES_NEW_SEED,
  bookHasOffers,
  chooseSwapVenue,
  lightningConnected,
  portfolioSats,
  swapDestination,
} from '../routing'

describe('swap routing', () => {
  it('uses Nostr when the book has someone else’s offer', () => {
    expect(chooseSwapVenue({ nodeConnected: true, offersExist: true })).toBe(
      'nostr'
    )
    expect(
      swapDestination({
        mainnet: false,
        nodeConnected: true,
        offersExist: true,
      })
    ).toBe('/p2p/trade?view=swap')
  })

  it('uses the Lightning maker when a node is connected and the book is empty', () => {
    expect(chooseSwapVenue({ nodeConnected: true, offersExist: false })).toBe(
      'lightning'
    )
    expect(
      swapDestination({
        mainnet: true,
        nodeConnected: true,
        offersExist: false,
      })
    ).toBe(TRADE_MARKET_MAKER_PATH)
  })

  it('stays on Nostr when nothing else is available', () => {
    expect(chooseSwapVenue({ nodeConnected: false, offersExist: false })).toBe(
      'nostr'
    )
  })

  it('ignores the user’s own and expired orders', () => {
    expect(
      bookHasOffers([
        { mine: true, state: 'open' },
        { mine: false, state: 'expired' },
        { mine: false, state: 'cancelled' },
      ])
    ).toBe(false)
    expect(bookHasOffers([{ mine: false, state: 'open' }])).toBe(true)
  })
})

describe('lightning gating', () => {
  it('requires a reachable node', () => {
    expect(
      lightningConnected({ accountName: 'desk', reachability: 'reachable' })
    ).toBe(true)
    expect(
      lightningConnected({ accountName: 'desk', reachability: 'unreachable' })
    ).toBe(false)
    expect(
      lightningConnected({ accountName: '', reachability: 'reachable' })
    ).toBe(false)
  })

  it('counts only usable inbound liquidity', () => {
    expect(
      inboundSats([
        { inbound_balance_msat: 1_500_000, ready: true },
        { inbound_balance_msat: 9_000_000, ready: false },
        { inbound_balance_msat: 2_000_000, is_usable: false, ready: true },
      ])
    ).toBe(1500)
    expect(canReceiveLightning([])).toBe(false)
  })

  it('records that a local node cannot reuse the on-chain seed', () => {
    expect(LOCAL_NODE_CREATES_NEW_SEED).toBe(true)
  })
})

describe('portfolio', () => {
  it('adds on-chain, Lightning, and sats held with assets', () => {
    expect(
      portfolioSats({ colored: 400, lightning: 1_000, onchain: 2_000 })
    ).toBe(3400)
    expect(
      portfolioSats({ colored: null, lightning: null, onchain: null })
    ).toBeNull()
  })
})

describe('deposit watch', () => {
  it('does not toast the first snapshot or an empty list that arrives later', () => {
    const opened = depositWatchStep({
      account: 'ln',
      baseline: undefined,
      dataReady: false,
      highestHeight: undefined,
      watchedAccount: undefined,
    })
    expect(opened.notify).toBe(false)
    const waiting = depositWatchStep({
      account: 'ln',
      baseline: undefined,
      dataReady: false,
      highestHeight: undefined,
      watchedAccount: 'ln',
    })
    expect(waiting.baseline).toBeUndefined()
    const baseline = depositWatchStep({
      account: 'ln',
      baseline: undefined,
      dataReady: true,
      highestHeight: 800_000,
      watchedAccount: 'ln',
    })
    expect(baseline).toMatchObject({ baseline: 800_000, notify: false })
  })

  it('toasts only a new block after the baseline', () => {
    const next = depositWatchStep({
      account: 'ln',
      baseline: 800_000,
      dataReady: true,
      highestHeight: 800_010,
      watchedAccount: 'ln',
    })
    expect(next.notify).toBe(true)
    expect(next.baseline).toBe(800_010)
  })

  it('drops the previous profile’s baseline when the account changes', () => {
    const switched = depositWatchStep({
      account: 'onchain',
      baseline: 10,
      dataReady: true,
      highestHeight: 900_000,
      watchedAccount: 'ln',
    })
    expect(switched).toMatchObject({
      account: 'onchain',
      baseline: undefined,
      notify: false,
    })
    const settled = depositWatchStep({
      account: 'onchain',
      baseline: undefined,
      dataReady: true,
      highestHeight: 900_000,
      watchedAccount: 'onchain',
    })
    expect(settled.notify).toBe(false)
    expect(settled.baseline).toBe(900_000)
  })
})

describe('LSP errors', () => {
  it('treats HTTP 502 as the provider being down', () => {
    const error = { data: { error: 'bad gateway' }, status: 502 }
    expect(lspIsUnavailable(error)).toBe(true)
    expect(lspStatus(error)).toBe(502)
  })

  it('leaves a normal validation error as a form problem', () => {
    expect(lspIsUnavailable(new Error('Unsupported network'))).toBe(false)
  })
})
