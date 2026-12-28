import {
  LdkChainSyncBlockSyncMode,
  LdkChainSyncTransactionSyncMode,
} from '@kaleidoswap/rln-sdk'
import type { LdkChainSync, UnlockRequest } from '@kaleidoswap/rln-sdk'

import { EVM_CHAINS } from '../constants/networks'
import { parseRpcUrl } from './utils'

export const DESKTOP_ANNOUNCE_ALIAS = 'kaleidoswap-desktop'

interface UnlockNodeSettings {
  rpc_connection_url: string
  indexer_url: string
  network?: string
}

interface BuildUnlockRequestArgs {
  nodeSettings: UnlockNodeSettings
  password: string
  announceAlias?: string
  announceAddresses?: string[]
}

// `parseRpcUrl` splits on the first `:` and `@`, so neither may appear in the
// username, and `@` may not appear in the password.
const BITCOIND_RPC_URL_RE = /^[^\s:@]+:[^\s@]*@[^\s:@/]+:\d{1,5}$/

/** An empty URL is valid: it selects indexer-only sync. */
export const isValidBitcoindRpcUrl = (url: string): boolean =>
  !url.trim() || BITCOIND_RPC_URL_RE.test(url.trim())

/**
 * RLN 0.9.0 picks how LDK follows the chain per unlock: from bitcoind
 * (BlockSync) or from the indexer alone (TransactionSync). A node configured
 * without an RPC connection URL gets indexer-only sync rather than the bogus
 * localhost credentials `parseRpcUrl` falls back to.
 */
export const buildChainSync = (
  nodeSettings: UnlockNodeSettings
): LdkChainSync => {
  if (!nodeSettings.rpc_connection_url?.trim()) {
    return {
      config: { indexer_url: nodeSettings.indexer_url },
      mode: LdkChainSyncTransactionSyncMode.TransactionSync,
    }
  }

  const rpcConfig = parseRpcUrl(nodeSettings.rpc_connection_url)
  return {
    config: {
      bitcoind_rpc_host: rpcConfig.host,
      bitcoind_rpc_password: rpcConfig.password,
      bitcoind_rpc_port: rpcConfig.port,
      bitcoind_rpc_username: rpcConfig.username,
    },
    mode: LdkChainSyncBlockSyncMode.BlockSync,
  }
}

export const buildUnlockRequest = ({
  nodeSettings,
  password,
  announceAlias,
  announceAddresses = [],
}: BuildUnlockRequestArgs): UnlockRequest => ({
  announce_addresses: announceAddresses,
  announce_alias: announceAlias,
  evm_chains: EVM_CHAINS[nodeSettings.network ?? ''] ?? {},
  indexer_url: nodeSettings.indexer_url,
  ldk_chain_sync: buildChainSync(nodeSettings),
  password,
})
