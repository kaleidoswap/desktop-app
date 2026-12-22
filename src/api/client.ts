import { RlnClient } from '@kaleidoswap/rln-sdk'
import { KaleidoClient } from 'kaleido-sdk'
import { NodeApiWrapper } from './node-api-wrapper'
import { getWalletOverride } from './wallet-override'

export interface MinimalState {
  nodeSettings: {
    data?: {
      node_url?: string
      bearer_token?: string
      default_maker_url?: string
    } | null
  }
}

let makerClient: KaleidoClient | null = null
let currentBaseUrl: string | null = null

let nodeApiWrapper: NodeApiWrapper | null = null
let currentNodeUrl: string | null = null
let currentAuthToken: string | null = null

export const buildLocalNodeUrl = (port: string | number): string =>
  `http://127.0.0.1:${port}`

export const normalizeNodeUrl = (
  nodeUrl?: string | null
): string | undefined => {
  if (!nodeUrl) return undefined

  try {
    const normalizedUrl = new URL(nodeUrl)
    if (normalizedUrl.hostname === 'localhost') {
      normalizedUrl.hostname = '127.0.0.1'
    }
    return normalizedUrl.toString().replace(/\/$/, '')
  } catch {
    return nodeUrl
  }
}

/** The maker/LSP client. The node's bearer token must never be passed to it. */
export const getKaleidoClient = async (
  state: MinimalState
): Promise<KaleidoClient> => {
  const baseUrl =
    state.nodeSettings.data?.default_maker_url || 'http://localhost:8000'

  if (!makerClient || currentBaseUrl !== baseUrl) {
    makerClient = KaleidoClient.create({ baseUrl, timeout: 60 })
    currentBaseUrl = baseUrl
  }

  return makerClient
}

const createNodeClient = (state: MinimalState, timeout: number): RlnClient =>
  RlnClient.create({
    apiKey: state.nodeSettings.data?.bearer_token,
    nodeUrl: normalizeNodeUrl(state.nodeSettings.data?.node_url) ?? '',
    timeout,
  })

export class MakerNotConfiguredError extends Error {
  constructor() {
    super('Maker API not configured: set a maker URL in Settings')
    this.name = 'MakerNotConfiguredError'
  }
}

/** The client for maker/LSP calls; throws when the account has no maker URL. */
export const getMakerClient = async (
  state: MinimalState
): Promise<KaleidoClient> => {
  if (!state.nodeSettings.data?.default_maker_url?.trim()) {
    throw new MakerNotConfiguredError()
  }
  return getKaleidoClient(state)
}

/**
 * Get the Node API wrapper with enhanced error handling and request defaults
 */
export const getNodeApiWrapper = async (
  state: MinimalState
): Promise<NodeApiWrapper> => {
  // the P2P wallet answers in place of a node while its pages are open
  return getWalletOverride() ?? getConnectedNodeApiWrapper(state)
}

/** The connected node itself, even while the P2P wallet answers for it. */
export const getConnectedNodeApiWrapper = (
  state: MinimalState
): NodeApiWrapper => {
  const nodeUrl = state.nodeSettings.data?.node_url ?? null
  const authToken = state.nodeSettings.data?.bearer_token ?? null

  if (
    !nodeApiWrapper ||
    currentNodeUrl !== nodeUrl ||
    currentAuthToken !== authToken
  ) {
    nodeApiWrapper = new NodeApiWrapper(createNodeClient(state, 60))
    currentNodeUrl = nodeUrl
    currentAuthToken = authToken
  }

  return nodeApiWrapper
}

/** Short-lived read-only probes must not wait for the wallet operation timeout. */
export const getNodeHealthApiWrapper = (state: MinimalState): NodeApiWrapper =>
  new NodeApiWrapper(createNodeClient(state, 5))
