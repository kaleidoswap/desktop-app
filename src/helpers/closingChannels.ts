/**
 * The node drops a channel as soon as it starts closing and reports its bitcoin
 * again only once it has been swept on-chain, about six blocks later. Keep the
 * amount in between, so that it does not look lost.
 */
export interface ClosingChannel {
  account: string
  channelId: string
  sats: number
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
  if (channel.sats <= 0) return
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
    .filter((item) => item.account === account && now - item.at < MAX_AGE)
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
