export const BTC_ASSET_ID: string = 'btc'
export const MIN_CHANNEL_CAPACITY = 50_000
export const MAX_CHANNEL_CAPACITY = 16_777_215
export const MSATS_PER_SAT = 1000
export const RGB_HTLC_MIN_SAT = 3000
export const DEFAULT_UTXO_SIZE = 3000
export const DEFAULT_RGB_ICON = 'rgb-logo.svg'
export const COIN_ICON_URL =
  'https://raw.githubusercontent.com/kaleidoswap/coinmarketcap-icons-cryptos/refs/heads/main/icons/'

export type BitcoinNetwork =
  'Regtest' | 'Testnet' | 'Mainnet' | 'Signet' | 'SignetCustom'

const NETWORK_DISPLAY_NAMES: Record<string, string> = {
  SignetCustom: 'Mutinynet',
}

export const getNetworkDisplayName = (network: string): string =>
  NETWORK_DISPLAY_NAMES[network] ?? network

export type RegtestConnectionType = 'local' | 'docker'

// Error constants
export const ERROR_NOT_ENOUGH_UNCOLORED =
  'No uncolored UTXOs are available (hint: call createutxos)'
export const ERROR_INSUFFICIENT_ALLOCATION_SLOT =
  'Cannot open channel: InsufficientAllocationSlots'
export const ERROR_INSUFFICIENT_UTXOs = [
  ERROR_NOT_ENOUGH_UNCOLORED,
  ERROR_INSUFFICIENT_ALLOCATION_SLOT,
]

// Bitcoin the peer gets when an asset channel opens.
export const ASSET_CHANNEL_PUSH_SATS = 3_100
