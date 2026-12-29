import { Button } from 'kaleido-ui'
import React from 'react'
import { useTranslation } from 'react-i18next'

import { BTC_ASSET_ID } from '../../../../../constants'
import {
  formatAssetAmountWithPrecision,
  parseNumberWithCommas,
} from '../../../../../helpers/number'
import { formatAmountInput } from '../../../../../helpers/amountInput'
import { toSats } from '../../../../../helpers/btcUnits'
import {
  bitcoinCoins,
  estimateOnchainFee,
} from '../../../../../helpers/onchainFee'
import { useBitcoinPrice } from '../../../../../hooks/useBitcoinPrice'
import { RouteBadge } from '../../../../Wallet/RouteBadge'
import { nodeApi } from '../../../../../slices/nodeApi/nodeApi.slice'
import { carrierSats } from '../paymentInput'
import { ConfirmationModalProps, HTLCStatus } from '../types'

import { DetailRow } from './DetailRow'

const RGB_HTLC_MIN_SAT = 3000

const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  pendingData,
  availableAssets,
  bitcoinUnit,
  feeRates,
  customFee,
  assets,
  isConfirming,
  onCancel,
  onConfirm,
  validationMessage,
  paymentStatus,
  isPollingStatus,
}) => {
  const { t } = useTranslation()
  const { formatFiat } = useBitcoinPrice()
  const { data: unspents } = nodeApi.useListUnspentsQuery(undefined, {
    skip:
      pendingData?.network === 'lightning' ||
      pendingData?.asset_id !== BTC_ASSET_ID,
  })
  if (!pendingData) return null

  const lightning = pendingData.network === 'lightning'
  const btc = pendingData.asset_id === BTC_ASSET_ID
  const unit =
    availableAssets.find((asset) => asset.value === pendingData.asset_id)
      ?.label ?? t('withdrawModal.main.labels.unknownAsset')
  const typed = Number(parseNumberWithCommas(String(pendingData.amount ?? '')))
  // An asset invoice with a set amount carries it in the asset's smallest unit.
  const invoiceUnits = lightning
    ? pendingData.decodedInvoice?.asset_amount
    : null
  const amount = `${
    invoiceUnits
      ? formatAssetAmountWithPrecision(
          invoiceUnits,
          pendingData.asset_id,
          bitcoinUnit,
          assets.data?.nia
        )
      : formatAmountInput(
          parseNumberWithCommas(String(pendingData.amount ?? ''))
        )
  } ${unit}`
  const carrier = lightning ? carrierSats(pendingData.decodedInvoice) : 0
  const carrierLabel = `${formatAssetAmountWithPrecision(carrier, 'BTC', bitcoinUnit)} ${
    bitcoinUnit === 'SAT' ? 'sats' : bitcoinUnit
  }`
  // More than a channel needs to carry an asset is a payment of its own.
  const paysBitcoinToo = carrier > RGB_HTLC_MIN_SAT
  const paid = paysBitcoinToo ? `${amount} + ${carrierLabel}` : amount
  const fiat = btc ? formatFiat(toSats(typed, bitcoinUnit)) : null
  const rate =
    pendingData.fee_rate === 'custom'
      ? Math.max(1, Math.round(customFee || 1))
      : (feeRates.find((fee) => fee.value === pendingData.fee_rate)?.rate ?? 1)
  const busy = isConfirming || !!isPollingStatus

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-2 py-3 text-center">
        <RouteBadge route={lightning ? 'lightning' : 'onchain'} />
        <p className="text-4xl font-bold tabular-nums text-content-primary">
          {paid}
        </p>
        {fiat && <p className="text-content-secondary">≈ {fiat}</p>}
      </div>

      <dl className="flex flex-col gap-3 rounded-xl bg-surface-overlay p-4">
        <div>
          <dt className="text-sm text-content-secondary">
            {t('withdrawModal.sent.to')}
          </dt>
          <dd className="custom-scrollbar mt-1 max-h-24 overflow-y-auto break-all font-mono text-xs leading-relaxed text-content-primary">
            {pendingData.address}
          </dd>
        </div>
        <DetailRow label={t('sendView.arrives')}>
          {lightning
            ? t('sendView.arrivesNow')
            : t(
                {
                  fast: 'sendView.arrivesIn',
                  normal: 'sendView.arrivesIn',
                  slow: 'sendView.arrivesIn',
                }[pendingData.fee_rate] ?? 'sendView.arrivesCustom',
                { count: { fast: 10, slow: 60 }[pendingData.fee_rate] ?? 30 }
              )}
        </DetailRow>
        <DetailRow label={t('sendView.fee')}>
          {lightning
            ? t('sendView.feeLightning')
            : btc
              ? t('sendView.about', {
                  amount: `${formatAssetAmountWithPrecision(
                    estimateOnchainFee(
                      bitcoinCoins(unspents?.unspents),
                      toSats(typed, bitcoinUnit),
                      rate
                    ),
                    'BTC',
                    bitcoinUnit
                  )} ${unit}`,
                })
              : t('sendView.feeRgb', { rate })}
        </DetailRow>
        {carrier > 0 && (
          <DetailRow label={t('sendView.carrier')} strong={paysBitcoinToo}>
            {carrierLabel}
          </DetailRow>
        )}
        {!lightning && !btc && pendingData.donation && (
          <DetailRow label={t('withdrawModal.form.donation.label')}>
            {t('common.yes')}
          </DetailRow>
        )}
      </dl>

      {!lightning && (
        <p className="text-sm text-content-secondary">
          {t(btc ? 'sendView.noUndo' : 'withdrawModal.confirmation.rgbNotice')}
        </p>
      )}

      {lightning && busy && (
        <p
          className="rounded-xl bg-surface-overlay px-4 py-3 text-sm text-content-primary"
          role="status"
        >
          {t('withdrawModal.confirmation.status.checking')}
        </p>
      )}
      {validationMessage && (
        <p
          className="rounded-xl bg-status-danger-subtle px-4 py-3 text-sm text-content-primary"
          role="alert"
        >
          {validationMessage.message}
        </p>
      )}

      <div className="mt-1 grid grid-cols-[auto_1fr] gap-2.5">
        <Button
          disabled={isConfirming}
          onClick={onCancel}
          size="lg"
          type="button"
          variant="surface"
        >
          {t('common.back')}
        </Button>
        <Button
          disabled={
            busy ||
            paymentStatus === HTLCStatus.Succeeded ||
            paymentStatus === HTLCStatus.Failed
          }
          onClick={onConfirm}
          size="lg"
          type="button"
        >
          {busy
            ? t('withdrawModal.paymentStatus.pending')
            : t(lightning ? 'sendView.pay' : 'sendView.send', {
                amount: paid,
              })}
        </Button>
      </div>
    </div>
  )
}

export { ConfirmationModal }
