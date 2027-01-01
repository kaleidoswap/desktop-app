import { TransferKind } from '@kaleidoswap/rln-sdk'

export type {
  Channel,
  AssetNIA as NiaAsset,
  AssetNIA as Asset,
} from '@kaleidoswap/rln-sdk'

export { TransferKind }

// Stub types for backwards compatibility (not in SDK)
export const Network = {
  Mainnet: 'mainnet',
  Regtest: 'regtest',
  Signet: 'signet',
  SignetCustom: 'signetcustom',
  Testnet: 'testnet',
} as const
export type Network = (typeof Network)[keyof typeof Network]

// Local types for Maker/Taker (not in SDK types)
export interface MakerInitRequest {
  qty_from: number
  qty_to: number
  from_asset?: string
  to_asset?: string
  timeout_sec: number
}
export interface MakerInitResponse {
  swapstring: string
  payment_secret: string
}
export interface MakerExecuteRequest {
  payment_secret: string
  swapstring: string
  taker_pubkey: string
}
export interface TakerRequest {
  swapstring: string
}
export interface AssignmentFungible {
  type: 'Fungible'
  value: number
}
export interface Assignment {
  type:
    | 'Fungible'
    | 'InflationRight'
    | 'Any'
    | 'NonFungible'
    | 'ReplaceRight'
    | 'LinkRight'
    | 'MintRight'
  value?: number
}

export interface SwapDetails {
  from_asset?: string | null
  to_asset?: string | null
  qty_from?: number
  qty_to?: number
  status?: string
  payment_hash?: string
  created_at?: number
  completed_at?: number | null
  initiated_at?: number | null
  requested_at?: number
}

export enum SwapStatus {
  Succeeded = 'Succeeded',
  Failed = 'Failed',
  Expired = 'Expired',
  Pending = 'Pending',
  Waiting = 'Waiting',
}

export interface Transfer {
  status?: string
  kind?: TransferKind
  requested_assignment?: Assignment | null
  assignments?: Assignment[]
  expiration_timestamp?: number | null
  transport_endpoints?: unknown[]
  txid?: string | null
  idx?: number
  created_at?: number
  recipient_id?: string | null
}
