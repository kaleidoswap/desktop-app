import {
  MAINNET_HOME_PATH,
  MAINNET_MAKER_PATH,
  MAINNET_MARKET_PATH,
  MAINNET_SWAP_PATH,
  P2P_HOME_PATH,
  P2P_MAKER_PATH,
  P2P_SWAP_PATH,
  P2P_TRADE_PATH,
  TRADE_MARKET_MAKER_PATH,
} from '../router/paths'

export type SwapVenue = 'nostr' | 'lightning'

/** A node is usable for Lightning only after it answers. A saved name is not enough. */
export function lightningConnected(input: {
  accountName?: string | null
  reachability?: string | null
}): boolean {
  return Boolean(input.accountName) && input.reachability === 'reachable'
}

/**
 * Prefer the Nostr book when someone else is offering. Otherwise use the
 * Lightning market maker when a node is connected. With neither, stay on Nostr.
 */
export function chooseSwapVenue(input: {
  offersExist: boolean
  nodeConnected: boolean
}): SwapVenue {
  if (input.offersExist) return 'nostr'
  if (input.nodeConnected) return 'lightning'
  return 'nostr'
}

export function swapDestination(input: {
  offersExist: boolean
  nodeConnected: boolean
  mainnet: boolean
}): string {
  if (chooseSwapVenue(input) === 'lightning') return TRADE_MARKET_MAKER_PATH
  const path = input.mainnet ? MAINNET_MARKET_PATH : P2P_TRADE_PATH
  return `${path}?view=book`
}

export function homePath(mainnet: boolean): string {
  return mainnet ? MAINNET_HOME_PATH : P2P_HOME_PATH
}

export function makerPath(mainnet: boolean): string {
  return mainnet ? MAINNET_MAKER_PATH : P2P_MAKER_PATH
}

export function swapEntryPath(mainnet: boolean): string {
  return mainnet ? MAINNET_SWAP_PATH : P2P_SWAP_PATH
}

/** Like the swap entry, but an open trading wallet always lands on the book, even an empty one. */
export function marketEntryPath(mainnet: boolean): string {
  return `${swapEntryPath(mainnet)}?view=book`
}

/**
 * `init` on the Lightning node accepts a password and returns a new mnemonic.
 * It cannot take the on-chain wallet phrase, so a local node is always a second seed.
 */
export const LOCAL_NODE_CREATES_NEW_SEED = true

/** A remote node already has a wallet. This app does not create or copy that seed. */
export const REMOTE_NODE_KEEPS_ITS_OWN_SEED = true

export function showBip21LightningBadge(canReceive: boolean): boolean {
  return canReceive
}

export function sendPlaceholderKey(nodeConnected: boolean): string {
  return nodeConnected ? 'ia.sendPlaceholderLightning' : 'ia.sendPlaceholder'
}

export function marketsSubtitleKey(nodeConnected: boolean): string {
  return nodeConnected ? 'ia.marketsSubtitleBoth' : 'ia.marketsSubtitleNostr'
}

/** The user's own orders are not a market. Expired rows are not either. */
export function bookHasOffers(
  orders: { mine?: boolean; state?: string | null }[]
): boolean {
  return orders.some(
    (order) =>
      !order.mine && order.state !== 'expired' && order.state !== 'cancelled'
  )
}

export function portfolioSats(input: {
  onchain: number | null
  lightning: number | null
  colored: number | null
}): number | null {
  const parts = [input.onchain, input.lightning, input.colored].filter(
    (value): value is number => value != null
  )
  if (!parts.length) return null
  return parts.reduce((sum, value) => sum + value, 0)
}
