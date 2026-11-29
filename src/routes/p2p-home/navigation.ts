import { invoke } from '@tauri-apps/api/core'
import {
  desktopPathname,
  KALEIDO_MIND_PATH,
  MAINNET_ACTIVITY_PATH,
  MAINNET_HOME_PATH,
  MAINNET_MAKER_PATH,
  MAINNET_MARKET_PATH,
  MAINNET_NODE_PATH,
  MAINNET_SETTINGS_PATH,
  MAINNET_SWAP_PATH,
  MAINNET_WALLET_PATH,
  P2P_ACTIVITY_PATH,
  P2P_BALANCE_PATH,
  P2P_HOME_PATH,
  P2P_MAKER_PATH,
  P2P_NODE_PATH,
  P2P_SETTINGS_PATH,
  P2P_SWAP_PATH,
  P2P_TRADE_PATH,
  WALLET_SETUP_PATH,
} from '../../app/router/paths'
import { walletAccountFor } from '../../constants/p2p'
import { appChannel, p2pNetworks, p2pProfileGet } from '../trade/nostr-p2p/p2p'
import {
  readWalletList,
  readSelectedWalletId,
  savedNetwork,
  saveNetwork,
  writeSelectedWalletId,
} from '../trade/nostr-p2p/wallets'

const sections = [
  [MAINNET_HOME_PATH, P2P_HOME_PATH],
  [MAINNET_MARKET_PATH, P2P_TRADE_PATH],
  [MAINNET_SWAP_PATH, P2P_SWAP_PATH],
  [MAINNET_MAKER_PATH, P2P_MAKER_PATH],
  [MAINNET_ACTIVITY_PATH, P2P_ACTIVITY_PATH],
  [MAINNET_NODE_PATH, P2P_NODE_PATH],
  [MAINNET_WALLET_PATH, P2P_BALANCE_PATH],
  [MAINNET_SETTINGS_PATH, P2P_SETTINGS_PATH],
] as const

const walletPair = [MAINNET_WALLET_PATH, P2P_BALANCE_PATH] as const

export function switchNetworkPath(path: string, mainnet: boolean): string {
  const pathname = desktopPathname(path)
  const pair = sections.find(
    ([main, test]) => pathname === main || pathname === test
  )
  return (pair ?? walletPair)[mainnet ? 0 : 1]
}

type Profile = 'mainnet' | 'test' | 'node' | 'mind'
export const CHOOSE_NETWORK = 'choose-network'

const entryKey = 'kaleidoswap.desktop.last-profile'
const walletContextKey = 'kaleidoswap.desktop.last-wallet-context'

export function lastWalletContext(): 'mainnet' | 'test' {
  try {
    const last =
      localStorage.getItem(walletContextKey) ?? localStorage.getItem(entryKey)
    return last === 'test' ? 'test' : 'mainnet'
  } catch {
    return 'mainnet'
  }
}

export function rememberWalletContext(context: 'mainnet' | 'test') {
  try {
    localStorage.setItem(walletContextKey, context)
  } catch {
    // The location still identifies the wallet context for this visit.
  }
}

export function rememberProfile(profile: Profile) {
  try {
    const walletContext =
      profile === 'node' || profile === 'mind' ? lastWalletContext() : profile
    rememberWalletContext(walletContext)
    localStorage.setItem(entryKey, profile)
  } catch {
    // Native account discovery also works without stored UI preferences.
  }
}

async function findTradingWallet() {
  const preferred = savedNetwork()
  const networks = (await p2pNetworks()).sort(
    (a, b) => Number(b.key === preferred) - Number(a.key === preferred)
  )
  for (const network of networks) {
    const selected = readSelectedWalletId(network.network)
    const wallets = readWalletList(network.network).sort(
      (a, b) => Number(b.id === selected) - Number(a.id === selected)
    )
    for (const wallet of wallets) {
      if (await p2pProfileGet(walletAccountFor(network, wallet.id)))
        return { network, wallet }
    }
  }
  return null
}

// Resume explicit choices first, then discover accounts from older installations.
export async function startupPath(mindOnly: boolean): Promise<string> {
  try {
    const last = localStorage.getItem(entryKey)
    if (last === 'mainnet') return MAINNET_HOME_PATH
    if (last === 'test') return P2P_HOME_PATH
    if (last === 'mind') return KALEIDO_MIND_PATH
    if (last === 'node') {
      // Older Mind-only sessions were tagged as node sessions even after disconnecting.
      if (mindOnly && !(await invoke('get_current_account')))
        return KALEIDO_MIND_PATH
      if (mindOnly) return WALLET_SETUP_PATH
      return lastWalletContext() === 'test' ? P2P_HOME_PATH : MAINNET_HOME_PATH
    }
  } catch {
    // Continue with native account discovery.
  }
  if (mindOnly) return KALEIDO_MIND_PATH
  if (!('__TAURI_INTERNALS__' in window)) return MAINNET_HOME_PATH
  try {
    const accounts = await invoke<unknown[]>('get_accounts')
    if (accounts.length) return MAINNET_HOME_PATH
  } catch {
    // Keep the account picker accessible when the native node database is unavailable.
    return WALLET_SETUP_PATH
  }
  // A build without the test daemon can still open its mainnet wallet.
  const existing = await findTradingWallet().catch(() => null)
  if (!existing) {
    const channel = await appChannel()
    if (channel === 'beta') {
      try {
        const networks = await p2pNetworks()
        if (networks.some((network) => network.key === 'SignetCustom')) {
          saveNetwork('SignetCustom')
          rememberProfile('test')
          // Home is the landing page; Mutinynet is the network a fresh beta opens.
          return P2P_HOME_PATH
        }
      } catch {
        // A beta build without the test daemon still opens mainnet.
      }
    }
    if (channel === null) {
      try {
        const networks = await p2pNetworks()
        if (networks.length > 0) return CHOOSE_NETWORK
      } catch {
        // No test networks to offer.
      }
    }
    return MAINNET_HOME_PATH
  }
  saveNetwork(existing.network.key)
  try {
    writeSelectedWalletId(existing.network.network, existing.wallet.id)
  } catch {
    // A restricted storage environment can still open the test wallet.
  }
  return P2P_HOME_PATH
}
