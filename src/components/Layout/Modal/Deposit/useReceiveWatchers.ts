import { useEffect, useRef, useState } from 'react'

import { getWalletOverride } from '../../../../api/wallet-override'
import { isBtcWalletTx } from '../../../../helpers/walletHistoryUtils'
import { marketApi } from '../../../../routes/trade/nostr-p2p/api'
import { nodeApi } from '../../../../slices/nodeApi/nodeApi.slice'
import { logger } from '../../../../utils/logger'
import type { WalletRgbAsset } from '../../../../utils/rgbUtils'

const POLL_MS = 8_000

// BTC is spendable after one confirmation and RGB invoices are created with
// `min_confirmations: 1` (see NodeApiWrapper.createRgbInvoice).
export const REQUIRED_CONFIRMATIONS = 1

export interface DetectedDeposit {
  txid?: string
  // Base units: sats for BTC, raw asset units for RGB.
  amount?: number
  confirmed: boolean
  confirmations?: number
}

// Watches the BTC wallet for an on-chain deposit while the receive screen is
// showing an address. rgb-lib returns mempool txs with no confirmation_time,
// so the deposit is reported as soon as it is broadcast. Every txid known when
// watching started is ignored; polling stops once the deposit confirms.
export const useOnchainDepositWatcher = (
  enabled: boolean
): DetectedDeposit | undefined => {
  const [startedAt] = useState(() => Date.now())
  const baseline = useRef<Set<string>>()
  const [deposit, setDeposit] = useState<DetectedDeposit>()

  useEffect(() => {
    if (!enabled || !getWalletOverride() || deposit?.confirmed) return
    let cancelled = false
    const sync = () => {
      if (!cancelled) void marketApi.refresh().catch(() => undefined)
    }
    sync()
    const id = setInterval(sync, POLL_MS)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [enabled, deposit?.confirmed])

  const { data, fulfilledTimeStamp } = nodeApi.useListTransactionsQuery(
    undefined,
    {
      pollingInterval: POLL_MS,
      refetchOnMountOrArgChange: true,
      skip: !enabled || !!deposit?.confirmed,
    }
  )

  useEffect(() => {
    const txs = data?.transactions
    if (!enabled || !txs || !fulfilledTimeStamp) return
    if (fulfilledTimeStamp < startedAt) return
    if (!baseline.current) {
      baseline.current = new Set(txs.map((tx) => tx.txid))
      return
    }
    const tx = deposit?.txid
      ? txs.find((t) => t.txid === deposit.txid)
      : txs.find(
          (t) =>
            !baseline.current!.has(t.txid) &&
            isBtcWalletTx(t.transaction_type) &&
            t.received - t.sent > 0
        )
    if (!tx) return
    const countedField = tx as { confirmations?: number }
    const counted =
      typeof countedField.confirmations === 'number'
        ? countedField.confirmations
        : tx.confirmation_time
          ? REQUIRED_CONFIRMATIONS
          : 0
    const next = {
      amount: tx.received - tx.sent,
      confirmations: counted,
      confirmed: counted >= REQUIRED_CONFIRMATIONS || !!tx.confirmation_time,
      txid: tx.txid,
    }
    if (next.txid !== deposit?.txid || next.confirmed !== deposit?.confirmed) {
      setDeposit(next)
    }
  }, [data, fulfilledTimeStamp, startedAt, enabled, deposit])

  return deposit
}

// Watches an RGB receive (blinded or witness) by its recipient id. The node
// only advances incoming transfers on `refreshtransfers`, so refresh before
// each poll. `WaitingConfirmations` means the consignment was accepted and the
// transfer is pending on-chain; `Settled` means it reached the confirmations.
export const useRgbReceiveWatcher = (
  assetId: string | undefined,
  recipientId: string | undefined,
  enabled: boolean,
  assets: WalletRgbAsset[]
): (DetectedDeposit & { asset?: WalletRgbAsset }) | undefined => {
  const [refresh] = nodeApi.useRefreshMutation()
  const { currentData, refetch } = nodeApi.useListTransfersQuery(assetId, {
    refetchOnMountOrArgChange: true,
    skip: !enabled || !recipientId,
  })
  const transfer = recipientId
    ? currentData?.transfers?.find(
        (t) =>
          t.recipient_id === recipientId &&
          (t.status === 'WaitingConfirmations' || t.status === 'Settled')
      )
    : undefined
  const isSettled = transfer?.status === 'Settled'
  const active = enabled && !!recipientId && !isSettled

  useEffect(() => {
    if (!active) return
    let cancelled = false
    const tick = async () => {
      try {
        await refresh({}).unwrap()
      } catch (err) {
        logger.warn('refreshTransfers failed while watching receive:', err)
      }
      if (!cancelled) refetch()
    }
    const id = setInterval(tick, POLL_MS)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [active, refresh, refetch])

  if (!enabled || !transfer) return undefined
  // rgb-lib may omit the contract from an unfiltered receipt. Only a filtered query
  // or an explicit contract ID links the transfer to its unit and precision.
  const receivedId =
    'asset_id' in transfer && typeof transfer.asset_id === 'string'
      ? transfer.asset_id
      : assetId
  const matches =
    receivedId && (!assetId || receivedId === assetId)
      ? assets.filter((a) => a.asset_id === receivedId)
      : []
  const asset = matches.length === 1 ? matches[0] : undefined
  const fungible =
    transfer.assignments?.filter((a) => a.type === 'Fungible') ?? []
  const total = fungible.reduce((sum, a) => sum + Number(a.value), 0)
  const identified =
    asset &&
    Number.isInteger(asset.precision) &&
    asset.precision >= 0 &&
    asset.precision <= 18
  return {
    amount:
      identified && fungible.length > 0 && Number.isSafeInteger(total)
        ? total
        : undefined,
    asset: identified ? asset : undefined,
    confirmed: isSettled,
    txid: transfer.txid ?? undefined,
  }
}
