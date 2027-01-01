import type { ListPaymentsResponse } from '@kaleidoswap/rln-sdk'

import { isBtcWalletTx } from '../../helpers/walletHistoryUtils'
import {
  SwapStatus,
  TransferKind,
  type SwapDetails,
  type Transfer,
} from '../../slices/nodeApi/types'
import { movesChannelFunds, transferAmount } from '../../utils/rgbUtils'
import type { Route } from './RouteBadge'

export interface Movement {
  id: string
  kind: 'received' | 'sent' | 'swapped'
  route: Route
  /** `null` is bitcoin, in sats. */
  assetId: string | null
  amount: number
  fromAssetId?: string | null
  /** Unix seconds. Absent while an on-chain transaction is unconfirmed. */
  at?: number
  pending: boolean
}

interface Transaction {
  txid?: string
  transaction_type?: string
  received?: number
  sent?: number
  confirmation_time?: { timestamp?: number } | null
}

const RECEIVED = new Set<unknown>([
  TransferKind.ReceiveBlind,
  TransferKind.ReceiveWitness,
])

/** Newest first. Failed operations moved no money, and unpaid invoices are not movements. */
export function recentMovements(
  {
    payments = [],
    swaps = { maker: [], taker: [] },
    transactions = [],
    transfers = {},
  }: {
    payments?: ListPaymentsResponse['payments']
    swaps?: { maker?: SwapDetails[]; taker?: SwapDetails[] }
    transactions?: Transaction[]
    transfers?: Record<string, Transfer[]>
  },
  limit = 3
): Movement[] {
  const maker = swaps.maker ?? []
  const taker = swaps.taker ?? []
  const swapHashes = new Set(
    [...maker, ...taker].map((swap) => swap.payment_hash).filter(Boolean)
  )
  const list: Movement[] = []

  for (const tx of transactions) {
    if (!isBtcWalletTx(tx.transaction_type)) continue
    const net = (tx.received ?? 0) - (tx.sent ?? 0)
    if (!net) continue
    const at = tx.confirmation_time?.timestamp
    list.push({
      amount: Math.abs(net),
      assetId: null,
      at,
      id: `tx:${tx.txid}`,
      kind: net > 0 ? 'received' : 'sent',
      pending: !at,
      route: 'onchain',
    })
  }

  for (const payment of payments ?? []) {
    const pending = payment.status === 'Pending'
    if (
      swapHashes.has(payment.payment_hash) ||
      (payment.status !== 'Succeeded' && !pending) ||
      (payment.inbound && pending)
    )
      continue
    const amount = payment.asset_id
      ? (payment.asset_amount ?? 0)
      : Math.floor((payment.amt_msat ?? 0) / 1000)
    if (!amount) continue
    list.push({
      amount,
      assetId: payment.asset_id ?? null,
      at: payment.created_at,
      id: `ln:${payment.payment_hash}`,
      kind: payment.inbound ? 'received' : 'sent',
      pending,
      route: 'lightning',
    })
  }

  // `from` and `to` are the taker's: a maker receives `from` and gives `to`.
  const swapped = [
    ...taker.map((swap) => ({
      gave: swap.from_asset,
      got: swap.to_asset,
      quantity: swap.qty_to,
      swap,
    })),
    ...maker.map((swap) => ({
      gave: swap.to_asset,
      got: swap.from_asset,
      quantity: swap.qty_from,
      swap,
    })),
  ]
  for (const { gave, got, quantity = 0, swap } of swapped) {
    if (swap.status !== SwapStatus.Succeeded) continue
    list.push({
      amount: got ? quantity : Math.floor(quantity / 1000),
      assetId: got ?? null,
      at: swap.completed_at ?? swap.initiated_at ?? swap.requested_at,
      fromAssetId: gave ?? null,
      id: `swap:${swap.payment_hash}`,
      kind: 'swapped',
      pending: false,
      route: 'lightning',
    })
  }

  for (const [assetId, rows] of Object.entries(transfers))
    for (const row of rows) {
      const received = RECEIVED.has(row.kind)
      if (!received && row.kind !== TransferKind.Send) continue
      if (movesChannelFunds(row)) continue
      // A sent asset has already left the balance; an unpaid request is nothing.
      if (
        row.status === 'Failed' ||
        (received && row.status === 'WaitingCounterparty')
      )
        continue
      const amount = transferAmount(row)
      if (!amount) continue
      list.push({
        amount,
        assetId,
        at: row.created_at,
        id: `rgb:${assetId}:${row.idx}`,
        kind: received ? 'received' : 'sent',
        pending: row.status !== 'Settled',
        route: 'onchain',
      })
    }

  return list
    .sort((a, b) => (b.at ?? Infinity) - (a.at ?? Infinity) || 0)
    .slice(0, limit)
}
