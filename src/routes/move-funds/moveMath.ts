import { MAX_CHANNEL_CAPACITY, MIN_CHANNEL_CAPACITY } from '../../constants'
import { estimateOnchainFee } from '../../helpers/onchainFee'

/** The fee rate the node uses for channel transactions, in sat/vB. */
const NODE_FEE_RATE = 7

/** Share of a channel that stays locked in it while it is open. */
const RESERVE = 0.01

/** Sats kept aside to pay for closing the channel. */
const CLOSE_FEE = 1_000

export type MoveProblem = 'low' | 'high' | 'funds'

export const moveFee = (coins: number[], sats: number) =>
  estimateOnchainFee(coins, sats, NODE_FEE_RATE)

export const usableAfterMove = (sats: number) =>
  Math.max(0, Math.floor(sats * (1 - RESERVE)) - CLOSE_FEE)

export function maxMove(available: number, coins: number[]): number {
  return Math.min(
    MAX_CHANNEL_CAPACITY,
    Math.max(0, available - moveFee(coins, available))
  )
}

/** Why `sats` cannot become a channel, or null when it can. */
export function moveProblem(
  sats: number,
  available: number,
  coins: number[]
): MoveProblem | null {
  if (sats < MIN_CHANNEL_CAPACITY) return 'low'
  if (sats > MAX_CHANNEL_CAPACITY) return 'high'
  if (sats + moveFee(coins, sats) > available) return 'funds'
  return null
}
