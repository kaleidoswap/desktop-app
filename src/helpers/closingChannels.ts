import type { Transfer } from '../slices/nodeApi/types'
import { movesChannelFunds, transferAmount } from '../utils/rgbUtils'

/**
 * The node drops a channel as soon as it starts closing and reports its funds
 * again only once they are back on-chain: about six blocks later, or about a
 * day after a forced close. Keep the amounts in between, so that they do not
 * look lost.
 */
export interface ClosingChannel {
  account: string
  channelId: string
  sats: number
  assetId?: string | null
  assetUnits?: number
  /** Unix seconds. */
  at: number
}

interface Transaction {
  received?: number
  sent?: number
  confirmation_time?: { timestamp?: number } | null
}

const KEY = 'closingChannels'
const MAX_AGE = 14 * 24 * 3600

export const closingAccount = (account: {
  network?: string
  name?: string
  node_url?: string
}) => JSON.stringify([account.network, account.name, account.node_url])

function read(): ClosingChannel[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function rememberClosing(channel: ClosingChannel) {
  if (channel.sats <= 0 && !channel.assetUnits) return
  localStorage.setItem(
    KEY,
    JSON.stringify([
      ...read().filter(
        (item) =>
          item.channelId !== channel.channelId && channel.at - item.at < MAX_AGE
      ),
      channel,
    ])
  )
}

/** Sats of closed channels that have not shown up on-chain yet. */
export function closingSats(
  account: string,
  transactions: Transaction[] | undefined,
  now = Date.now() / 1000
): number {
  if (!transactions) return 0
  const arrivals = transactions.filter((tx) => tx.received && !tx.sent)
  return read()
    .filter(
      (item) =>
        item.account === account && item.sats > 0 && now - item.at < MAX_AGE
    )
    .reduce((sum, item) => {
      // What arrives is the balance less the fees of closing and sweeping.
      const index = arrivals.findIndex(
        (tx) =>
          tx.received! <= item.sats &&
          tx.received! >= item.sats / 2 &&
          (tx.confirmation_time?.timestamp ?? Infinity) >= item.at
      )
      if (index < 0) return sum + item.sats
      arrivals.splice(index, 1)
      return sum
    }, 0)
}

/** Units of an asset from closed channels that the node does not list yet. */
export function closingAssetUnits(
  account: string,
  assetId: string,
  transfers: Transfer[] | undefined,
  now = Date.now() / 1000
): number {
  if (!transfers) return 0
  const arrivals = transfers.filter(
    (transfer) => transfer.kind !== 'Send' && movesChannelFunds(transfer)
  )
  return read()
    .filter(
      (item) =>
        item.account === account &&
        item.assetId === assetId &&
        now - item.at < MAX_AGE
    )
    .reduce((sum, item) => {
      const index = arrivals.findIndex(
        (transfer) =>
          (transfer.created_at ?? 0) >= item.at &&
          transferAmount(transfer) === item.assetUnits
      )
      if (index < 0) return sum + (item.assetUnits ?? 0)
      arrivals.splice(index, 1)
      return sum
    }, 0)
}
