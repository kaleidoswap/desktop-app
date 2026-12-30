import { marketApi, type Trade } from './api'
import { usePoll } from './market/hooks'
import { heldWithAssets } from './notices'

/** Sats held with assets: the wallet's own figure, or an estimate from past buys without it. */
export function useHeldSats(trades: readonly Trade[]) {
  const { data } = usePoll(marketApi.heldSats, 15_000)
  return typeof data === 'number'
    ? { incomplete: false, sat: data }
    : heldWithAssets(trades)
}
