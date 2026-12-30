import { Assignment, NiaAsset } from '../slices/nodeApi/nodeApi.slice'
import { TransferKind, type Transfer } from '../slices/nodeApi/types'
import listings from '../constants/rgb-asset-listings.json'

// Sources for the pinned on-chain BFA contracts:
// Signet: https://github.com/UTEXO-Protocol/rgb-lib-wasm/issues/134#issuecomment-7102964005
// Mainnet: https://github.com/UTEXO-Protocol/enclave-signer/releases/tag/prod-mainnet-v0.1.0
// Mutinynet: https://faucet.mutinynet.kaleidoswap.com/api/info (onchain rail).
export function onchainUsdtId(network: string | undefined): string | undefined {
  if (!network || !Object.hasOwn(listings, network)) return undefined
  return listings[network as keyof typeof listings].find(
    (listing) => listing.ticker === 'USDT'
  )?.asset_id
}

// An issuer may choose the same ticker as USDT or BTC. Only the chain's pinned
// USDT contract gets its brand icon in on-chain asset lists.
export function rgbIconTicker(
  id: string,
  ticker: string,
  network: string | undefined
): string {
  const pinned = onchainUsdtId(network)
  if (pinned && id === pinned) return 'USDT'
  return ['BTC', 'USDT', 'USDT0', 'USD₮'].includes(ticker.toUpperCase())
    ? ''
    : ticker
}

// Helper function to extract amount from assignment
export const getAssignmentAmount = (assignment: Assignment): number => {
  switch (assignment.type) {
    case 'Fungible':
      return assignment.value || 0
    case 'InflationRight':
      return assignment.value || 0
    case 'Any':
    case 'NonFungible':
    case 'ReplaceRight':
    default:
      return 0
  }
}

/** Opens or closes a channel: the node moves the asset without an invoice. */
export const movesChannelFunds = (transfer: Transfer): boolean =>
  (transfer.kind === TransferKind.Send ||
    transfer.kind === TransferKind.ReceiveWitness) &&
  transfer.transport_endpoints?.length === 0

/**
 * What a transfer moved. `assignments` is what this wallet got, which on a send
 * is only the change, so a send reads the amount it was asked for.
 */
export const transferAmount = (transfer: Transfer): number => {
  const requested = transfer.requested_assignment
    ? getAssignmentAmount(transfer.requested_assignment)
    : 0
  if (transfer.kind === TransferKind.Send) return requested
  const received = (transfer.assignments ?? []).reduce(
    (sum, assignment) => sum + getAssignmentAmount(assignment),
    0
  )
  return received || requested
}

interface ListAssetsLike {
  bfa?: unknown[] | null
  nia?: unknown[] | null
  cfa?: unknown[] | null
  uda?: unknown[] | null
  ifa?: unknown[] | null
}

/**
 * Combine the asset schemas returned by `listassets`
 * into a single display-ready list.
 *
 * Historically the dashboard and most asset lists only read `data.nia`, so a
 * received collectible (CFA), unique (UDA) or inflatable (IFA) asset never
 * showed up even though the node knew about it. CFA assets carry no `ticker`,
 * so we fall back to `name` (then asset_id) to keep a stable display label.
 */
export type WalletRgbAsset = NiaAsset & { schema: string }

export const getAllRgbAssets = (
  data: ListAssetsLike | undefined | null
): WalletRgbAsset[] => {
  if (!data) return []
  const groups = ['nia', 'cfa', 'uda', 'ifa', 'bfa'] as const
  return groups.flatMap((schema) =>
    (data[schema] ?? []).map((asset) => {
      const a = asset as Record<string, unknown>
      return {
        ...a,
        schema: schema.toUpperCase(),
        ticker: a.ticker ?? a.name ?? a.asset_id,
      } as WalletRgbAsset
    })
  )
}

const fungibleAssets = new WeakMap<ListAssetsLike, WalletRgbAsset[]>()

/**
 * The assets that can be traded or moved over Lightning by amount: NIA, IFA and
 * BFA (bridged). The result is stable per response, so it can be a hook dependency.
 */
export function getFungibleAssets(data: ListAssetsLike): WalletRgbAsset[]
export function getFungibleAssets(
  data: ListAssetsLike | undefined | null
): WalletRgbAsset[] | undefined
export function getFungibleAssets(data: ListAssetsLike | undefined | null) {
  if (!data) return undefined
  let assets = fungibleAssets.get(data)
  if (!assets) {
    assets = getAllRgbAssets({ bfa: data.bfa, ifa: data.ifa, nia: data.nia })
    fungibleAssets.set(data, assets)
  }
  return assets
}
