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

interface LiveChannel {
  channel_id?: string
  status?: string
  local_balance_sat?: number
  asset_id?: string | null
  asset_local_amount?: number | null
}

const isListed = (item: ClosingChannel, listed: LiveChannel[]) =>
  listed.some((channel) => channel.channel_id === item.channelId)

const SEEN_KEY = 'seenChannels'
type Seen = Record<string, ClosingChannel[]>

function readSeen(): Seen {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

/**
 * The other node can close a channel at any time, even while this app is shut,
 * and nothing announces it: the channel is just no longer listed. Compare with
 * the last list of the same node and remember what went missing. Returns how
 * many channels with funds did.
 */
export function noticeClosedChannels(
  account: string,
  nodeId: string,
  channels: LiveChannel[],
  now = Math.floor(Date.now() / 1000)
): number {
  const seen = readSeen()
  const live = new Set(channels.map((channel) => channel.channel_id))
  const known = new Set(read().map((item) => item.channelId))
  const gone = (seen[nodeId] ?? []).filter(
    (item) =>
      !live.has(item.channelId) &&
      !known.has(item.channelId) &&
      now - item.at < MAX_AGE &&
      (item.sats > 0 || !!item.assetUnits)
  )
  gone.forEach((item) => rememberClosing({ ...item, account }))
  seen[nodeId] = channels
    // One that never opened took no funds.
    .filter((channel) => channel.channel_id && channel.status !== 'Opening')
    .map((channel) => ({
      account,
      assetId: channel.asset_id,
      assetUnits: channel.asset_local_amount ?? 0,
      at: now,
      channelId: channel.channel_id!,
      sats: channel.local_balance_sat ?? 0,
    }))
  localStorage.setItem(SEEN_KEY, JSON.stringify(seen))
  return gone.length
}

/** Sats of closed channels that have not shown up on-chain yet. One still listed counts there. */
export function closingSats(
  account: string,
  transactions: Transaction[] | undefined,
  now = Date.now() / 1000,
  listed: LiveChannel[] = []
): number {
  if (!transactions) return 0
  const arrivals = transactions.filter((tx) => tx.received && !tx.sent)
  return read()
    .filter(
      (item) =>
        item.account === account &&
        item.sats > 0 &&
        now - item.at < MAX_AGE &&
        !isListed(item, listed)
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
  now = Date.now() / 1000,
  listed: LiveChannel[] = []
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
        now - item.at < MAX_AGE &&
        !isListed(item, listed)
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
