import Decimal from 'decimal.js'

import { getAllRgbAssets } from '../utils/rgbUtils'
import { getNumberLocale } from './number'

export type AssetInfo = {
  label: string
  precision: number
  fullId: string
}

export const formatBitcoinAmount = (
  amount: string | number,
  bitcoinUnit: string
): string => {
  const locale = getNumberLocale()
  const amountDecimal = new Decimal(amount)
  if (bitcoinUnit === 'SAT') {
    return amountDecimal.toNumber().toLocaleString(locale, {
      maximumFractionDigits: 0,
      useGrouping: true,
    })
  } else {
    return amountDecimal.div(100000000).toNumber().toLocaleString(locale, {
      maximumFractionDigits: 8,
      minimumFractionDigits: 8,
      useGrouping: true,
    })
  }
}

export const formatAssetAmount = (
  amount: string | number,
  isBtc: boolean,
  bitcoinUnit: string,
  precision: number
): string => {
  if (isBtc) {
    return formatBitcoinAmount(amount, bitcoinUnit)
  }
  const locale = getNumberLocale()
  const amountDecimal = new Decimal(amount)
  return amountDecimal
    .div(Math.pow(10, precision))
    .toNumber()
    .toLocaleString(locale, {
      maximumFractionDigits: precision,
      minimumFractionDigits: 0,
      useGrouping: true,
    })
}

// On-chain transaction types that are NOT plain BTC deposits/withdrawals:
// `RgbSend` (an RGB-colored asset send) and `CreateUtxos` (internal UTXO
// creation for RGB). RGB asset movements are surfaced in the Assets history
// instead, so they are excluded from BTC deposit/withdraw history. Every other
// type (`Incoming`, `SendBtc`, `Drain`, and the legacy `User`) is treated as a
// BTC wallet movement; its direction is derived from the net sent/received
// amount, which keeps this correct across node `transaction_type` renames.
const NON_BTC_WALLET_TX_TYPES = new Set(['RgbSend', 'CreateUtxos'])

export const isBtcWalletTx = (
  transactionType: string | null | undefined
): boolean => !NON_BTC_WALLET_TX_TYPES.has(transactionType ?? '')

export const resolveAssetInfo = (
  assetId: string | null | undefined,
  listAssetsData: any
): AssetInfo | null => {
  if (!assetId) return null

  const asset = getAllRgbAssets(listAssetsData).find(
    (a) => a.asset_id === assetId
  )
  if (asset)
    return {
      fullId: assetId,
      label: asset.ticker,
      precision: asset.precision ?? 0,
    }

  return {
    fullId: assetId,
    label: assetId,
    precision: 0,
  }
}
