import type { EvmChain } from '@kaleidoswap/rln-sdk'

export interface NetworkDefaults {
  // Empty = LDK syncs from the indexer alone (no bitcoind). Only the
  // regtest presets, which always ship a bitcoind, default to BlockSync.
  rpc_connection_url: string
  indexer_url: string
  proxy_endpoint: string
  daemon_listening_port: string
  ldk_peer_listening_port: string
  default_lsp_url: string
  default_maker_url: string
}

export const NETWORK_DEFAULTS: Record<string, NetworkDefaults> = {
  // Node started by the maker docker stack (`make start-channels`).
  // The rgb-lightning-node runs INSIDE the compose network, so it reaches its
  // backends via docker-internal hostnames (bitcoind / esplora / myproxy.local),
  // not localhost — even though the desktop connects to it on localhost:3001.
  LocalDockerRegtest: {
    daemon_listening_port: '3001',
    default_lsp_url: 'http://localhost:8000/',
    default_maker_url: 'http://localhost:8000/',
    indexer_url: 'http://esplora:3000',
    ldk_peer_listening_port: '9735',
    proxy_endpoint: 'rpc://myproxy.local:3000/json-rpc',
    rpc_connection_url: 'user:password@bitcoind:18443',
  },
  LocalRegtest: {
    daemon_listening_port: '3001',
    default_lsp_url: 'http://localhost:8000/',
    default_maker_url: 'http://localhost:8000/',
    indexer_url: 'localhost:50001',
    ldk_peer_listening_port: '9735',
    proxy_endpoint: 'rpc://myproxy.local:3000/json-rpc',
    rpc_connection_url: 'user:password@localhost:18443',
  },
  // No public mainnet maker/LSP: the user enters their maker's URL.
  Mainnet: {
    daemon_listening_port: '3001',
    default_lsp_url: '',
    default_maker_url: '',
    indexer_url: '127.0.0.1:50001',
    ldk_peer_listening_port: '9735',
    proxy_endpoint: 'rpc://127.0.0.1:3000/json-rpc',
    rpc_connection_url: '',
  },
  Regtest: {
    daemon_listening_port: '3001',
    default_lsp_url: '',
    default_maker_url: '',
    indexer_url: 'electrum.rgbtools.org:50041',
    ldk_peer_listening_port: '9735',
    proxy_endpoint: 'rpcs://proxy.iriswallet.com/1.0/json-rpc',
    rpc_connection_url: 'user:password@regtest-bitcoind.rgbtools.org:80',
  },

  Signet: {
    daemon_listening_port: '3001',
    default_lsp_url: '',
    default_maker_url: '',
    indexer_url: '',
    ldk_peer_listening_port: '9735',
    proxy_endpoint: 'rpcs://proxy-v1.kaleidoswap.com/json-rpc',
    rpc_connection_url: '',
  },
  SignetCustom: {
    daemon_listening_port: '3001',
    default_lsp_url: 'https://api.signet.kaleidoswap.com/',
    default_maker_url: 'https://api.signet.kaleidoswap.com/',
    indexer_url: 'https://esplora.mutinynet.kaleidoswap.com',
    ldk_peer_listening_port: '9735',
    proxy_endpoint: 'rpcs://proxy-v1.kaleidoswap.com/json-rpc',
    rpc_connection_url: '',
  },
  Testnet: {
    daemon_listening_port: '3001',
    default_lsp_url: '',
    default_maker_url: '',
    indexer_url: 'ssl://electrum.iriswallet.com:50013',
    ldk_peer_listening_port: '9735',
    proxy_endpoint: 'rpcs://proxy.iriswallet.com/1.0/json-rpc',
    rpc_connection_url: '',
  },
}

// The maker URLs to seed a brand-new node's config with.
export const getDefaultMakerUrls = (network: string): string[] => {
  const url = NETWORK_DEFAULTS[network]?.default_maker_url
  return url ? [url] : []
}

// EVM chains, by EIP-155 chain ID, on which the node confirms the mints of
// bridged (BFA) assets. Mutinynet's test USDT is bridged from Ethereum Sepolia.
export const EVM_CHAINS: Record<string, Record<string, EvmChain>> = {
  SignetCustom: {
    '11155111': {
      max_mint_lock_blocks: 100_000,
      min_mint_lock_blocks: 10,
      rpc_url: 'https://ethereum-sepolia-rpc.publicnode.com',
    },
  },
}
