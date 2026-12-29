import { cn, Icon } from 'kaleido-ui'
import { useState } from 'react'
import { Controller } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { getWalletOverride } from '../../../../../api/wallet-override'
import {
  lightningConnected,
  sendPlaceholderKey,
} from '../../../../../app/ia/routing'
import { useAppSelector } from '../../../../../app/store/hooks'
import { BTC_ASSET_ID } from '../../../../../constants'
import {
  formatAmountInput,
  parseAmountInput,
} from '../../../../../helpers/amountInput'
import { toSats } from '../../../../../helpers/btcUnits'
import {
  formatAssetAmountWithPrecision,
  getAssetPrecision,
  parseNumberWithCommas,
} from '../../../../../helpers/number'
import {
  bitcoinCoins,
  estimateOnchainFee,
  maxOnchainAmount,
} from '../../../../../helpers/onchainFee'
import { useBitcoinPrice } from '../../../../../hooks/useBitcoinPrice'
import {
  nodeApi,
  type NiaAsset,
} from '../../../../../slices/nodeApi/nodeApi.slice'
import { getAssignmentAmount } from '../../../../../utils/rgbUtils'
import { RouteBadge } from '../../../../Wallet/RouteBadge'
import { carrierSats } from '../paymentInput'
import { WithdrawFormProps } from '../types'

import { DetailRow } from './DetailRow'
import { LightningInvoiceDetails } from './LightningInvoiceDetails'
import { PaymentStatus } from './PaymentStatus'
import { RGBInvoiceDetails } from './RGBInvoiceDetails'

// Kept free in a channel so that it stays usable.
const RGB_HTLC_MIN_SAT = 3000

const plainAmount = (value: unknown) =>
  value ? parseNumberWithCommas(String(value)) : ''

const inputClass =
  'w-full rounded-xl bg-surface-overlay px-4 py-3 text-content-primary placeholder:text-content-tertiary focus:outline-2 focus:outline-ring'

const WithdrawForm = ({
  form,
  addressType,
  validationMessage,
  clearValidationError,
  maxAssetCapacities,
  isDecodingInvoice,
  showAssetDropdown,
  decodedInvoice,
  decodedRgbInvoice,
  assetId,
  assetBalance,
  bitcoinUnit,
  availableAssets,
  feeRates,
  feeRate,
  customFee,
  paymentStatus,
  isPollingStatus,
  assets,
  handleInvoiceChange,
  handlePasteFromClipboard,
  setShowAssetDropdown,
  setValue,
  fetchAssetBalance,
  getMinAmount,
  getMinAmountMessage,
  setCustomFee,
  onSubmit,
}: WithdrawFormProps) => {
  const { t } = useTranslation()
  const { formatFiat } = useBitcoinPrice()
  const nodeName = useAppSelector((state) => state.nodeSettings.data.name)
  const reachability = useAppSelector((state) => state.node.reachability)
  const [showFees, setShowFees] = useState(false)
  const {
    control,
    formState: { errors },
  } = form

  const lightning = addressType === 'lightning'
  const rgb = addressType === 'rgb'
  const onchain = addressType === 'bitcoin' || rgb
  const known = lightning || onchain
  const btc = assetId === BTC_ASSET_ID
  const rgbAssets: NiaAsset[] = assets.data?.nia ?? []
  const precision = getAssetPrecision(assetId, bitcoinUnit, rgbAssets)
  const unit = availableAssets.find((asset) => asset.value === assetId)?.label
  const label = (raw: number, asset = assetId) =>
    `${formatAssetAmountWithPrecision(raw, asset === BTC_ASSET_ID ? 'BTC' : asset, bitcoinUnit, rgbAssets)} ${
      availableAssets.find((item) => item.value === asset)?.label ?? ''
    }`.trim()

  const unspents = nodeApi.useListUnspentsQuery(undefined, {
    skip: addressType !== 'bitcoin',
  })
  const coins = bitcoinCoins(unspents.data?.unspents)
  const rate =
    feeRate === 'custom'
      ? Math.max(1, Math.round(customFee || 1))
      : (feeRates.find((fee) => fee.value === feeRate)?.rate ?? 1)

  // An invoice that names its amount leaves nothing to type.
  const requested = decodedRgbInvoice?.assignment
    ? getAssignmentAmount(decodedRgbInvoice.assignment)
    : undefined
  const fixedRaw = lightning
    ? decodedInvoice?.asset_id
      ? decodedInvoice.asset_amount || undefined
      : decodedInvoice?.amt_msat
        ? decodedInvoice.amt_msat / 1000
        : undefined
    : rgb && !btc
      ? requested || undefined
      : undefined

  const maxRaw = lightning
    ? btc
      ? Math.max(0, assetBalance - RGB_HTLC_MIN_SAT)
      : maxAssetCapacities[assetId] || 0
    : btc
      ? maxOnchainAmount(assetBalance, coins, rate)
      : assetBalance
  const toRaw = (value: unknown) => {
    const amount = parseFloat(parseNumberWithCommas(String(value ?? '')))
    if (!Number.isFinite(amount)) return NaN
    return btc
      ? toSats(amount, bitcoinUnit)
      : Math.round(amount * 10 ** precision)
  }
  const typedRaw = toRaw(form.watch('amount'))
  const amountRaw = fixedRaw ?? (typedRaw > 0 ? typedRaw : 0)
  const fee =
    addressType === 'bitcoin'
      ? estimateOnchainFee(coins, amountRaw, rate)
      : undefined

  const speed = {
    custom: t('sendView.arrivesCustom'),
    fast: t('sendView.arrivesIn', { count: 10 }),
    normal: t('sendView.arrivesIn', { count: 30 }),
    slow: t('sendView.arrivesIn', { count: 60 }),
  }[feeRate]

  const error = validationMessage?.type === 'error'

  return (
    <form
      className="flex flex-col gap-4"
      id="withdraw-form"
      onSubmit={form.handleSubmit(onSubmit)}
    >
      <div>
        <label
          className="mb-2 block text-sm text-content-secondary"
          htmlFor="send-to"
        >
          {t('sendView.to')}
        </label>
        <div className="relative">
          <Controller
            control={control}
            name="address"
            render={({ field }) => (
              <input
                {...field}
                aria-invalid={error || addressType === 'invalid'}
                autoComplete="off"
                autoFocus
                className={cn(inputClass, 'pr-12')}
                id="send-to"
                onChange={(event) => {
                  field.onChange(event)
                  handleInvoiceChange(event)
                }}
                placeholder={t(
                  sendPlaceholderKey(
                    !getWalletOverride() &&
                      lightningConnected({
                        accountName: nodeName,
                        reachability,
                      })
                  )
                )}
                spellCheck={false}
                type="text"
              />
            )}
            rules={{ required: t('withdrawModal.form.addressRequired') }}
          />
          <button
            aria-label={t('sendView.paste')}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-content-secondary transition-colors hover:text-brand"
            onClick={handlePasteFromClipboard}
            title={t('sendView.paste')}
            type="button"
          >
            <Icon name="content_paste" size="sm" />
          </button>
        </div>
        {errors.address && (
          <p className="mt-2 text-sm text-status-danger" role="alert">
            {errors.address.message}
          </p>
        )}
        {isDecodingInvoice && (
          <p className="mt-3 text-sm text-content-secondary" role="status">
            {t('withdrawModal.form.analyzing')}
          </p>
        )}
        {known && (
          <p className="mt-3 flex items-center gap-3 text-sm text-content-secondary">
            <RouteBadge route={lightning ? 'lightning' : 'onchain'} />
            {t(
              lightning
                ? 'sendView.isLightning'
                : rgb
                  ? 'sendView.isRgb'
                  : 'sendView.isBitcoin'
            )}
          </p>
        )}
        {validationMessage && (
          <p
            className={cn(
              'mt-3 rounded-xl px-4 py-3 text-sm text-content-primary',
              error ? 'bg-status-danger-subtle' : 'bg-surface-overlay'
            )}
            role={error ? 'alert' : 'status'}
          >
            {validationMessage.message}
          </p>
        )}
      </div>

      {known && rgb && !decodedRgbInvoice?.asset_id && (
        <div className="flex flex-col gap-1 rounded-xl bg-surface-overlay p-1">
          <button
            aria-expanded={showAssetDropdown}
            className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-content-primary"
            onClick={() => setShowAssetDropdown(!showAssetDropdown)}
            type="button"
          >
            {btc
              ? t('withdrawModal.form.assetSelector.placeholder')
              : (unit ?? t('withdrawModal.form.assetSelector.placeholder'))}
            <Icon name="expand_more" size="sm" />
          </button>
          {showAssetDropdown &&
            availableAssets
              .filter((asset) => asset.value !== BTC_ASSET_ID)
              .map((asset) => (
                <button
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-content-primary hover:bg-surface-high"
                  key={asset.value}
                  onClick={() => {
                    setValue('asset_id', asset.value)
                    setShowAssetDropdown(false)
                    clearValidationError()
                    void fetchAssetBalance(asset.value)
                  }}
                  type="button"
                >
                  {asset.label}
                  <span className="font-mono text-xs text-content-tertiary">
                    {asset.value.slice(4, 8)}…{asset.value.slice(-4)}
                  </span>
                </button>
              ))}
        </div>
      )}

      {known &&
        !(rgb && btc) &&
        (fixedRaw !== undefined ? (
          <div className="py-3 text-center">
            <p className="text-4xl font-bold tabular-nums text-content-primary">
              {label(fixedRaw, decodedInvoice?.asset_id ?? assetId)}
            </p>
            {btc && formatFiat(fixedRaw) && (
              <p className="mt-1 text-content-secondary">
                ≈ {formatFiat(fixedRaw)}
              </p>
            )}
          </div>
        ) : (
          <div className="py-3 text-center">
            <Controller
              control={control}
              name="amount"
              render={({ field }) => (
                <>
                  <label className="flex items-baseline justify-center gap-2">
                    <span className="sr-only">
                      {t('withdrawModal.form.amount.label')}
                    </span>
                    <input
                      autoComplete="off"
                      className="min-w-[1ch] max-w-full bg-transparent text-right text-4xl font-bold tabular-nums text-content-primary placeholder:text-content-tertiary focus:outline-none"
                      inputMode="decimal"
                      onChange={(event) => {
                        field.onChange(
                          parseAmountInput(
                            event.target.value,
                            plainAmount(field.value),
                            precision
                          )
                        )
                        form.clearErrors('amount')
                      }}
                      placeholder="0"
                      style={{
                        width: `${Math.max(1, formatAmountInput(plainAmount(field.value)).length) + 0.5}ch`,
                      }}
                      type="text"
                      value={formatAmountInput(plainAmount(field.value))}
                    />
                    <span className="text-xl font-bold text-content-primary">
                      {unit}
                    </span>
                  </label>
                  <p className="mt-2 flex items-center justify-center gap-3 text-sm text-content-secondary">
                    {btc && amountRaw > 0 && formatFiat(amountRaw) && (
                      <span>≈ {formatFiat(amountRaw)}</span>
                    )}
                    {maxRaw > 0 && (
                      <button
                        className="font-medium text-brand hover:underline"
                        onClick={() => {
                          field.onChange(
                            parseNumberWithCommas(
                              formatAssetAmountWithPrecision(
                                Math.floor(maxRaw),
                                btc ? 'BTC' : assetId,
                                bitcoinUnit,
                                rgbAssets,
                                'en-US'
                              )
                            )
                          )
                          form.clearErrors('amount')
                        }}
                        type="button"
                      >
                        {t('sendView.useMax')}
                      </button>
                    )}
                  </p>
                </>
              )}
              rules={{
                validate: {
                  isNumber: (value: unknown) =>
                    toRaw(value) > 0 || t('sendView.enterAmount'),
                  maxValue: (value: unknown) =>
                    toRaw(value) <= (lightning ? maxRaw : assetBalance) ||
                    t('sendView.tooMuch', {
                      amount: label(Math.floor(maxRaw)),
                    }),
                  minValue: (value: unknown) =>
                    parseFloat(parseNumberWithCommas(String(value))) >=
                      getMinAmount() ||
                    t('sendView.tooLittle', { amount: getMinAmountMessage() }),
                },
              }}
            />
            {errors.amount && (
              <p className="mt-2 text-sm text-status-danger" role="alert">
                {errors.amount.message}
              </p>
            )}
          </div>
        ))}

      {isPollingStatus && paymentStatus && (
        <PaymentStatus
          isPollingStatus={isPollingStatus}
          paymentStatus={paymentStatus}
        />
      )}

      {known && (
        <dl className="flex flex-col gap-3 rounded-xl bg-surface-overlay p-4">
          <DetailRow
            label={t(
              !lightning
                ? 'sendView.availableOnchain'
                : btc
                  ? 'ux.paymentLimit'
                  : 'sendView.availableLn'
            )}
          >
            {label(
              lightning && !btc
                ? maxAssetCapacities[assetId] || 0
                : assetBalance
            )}
          </DetailRow>
          {carrierSats(decodedInvoice) > 0 && lightning && (
            <DetailRow label={t('sendView.carrier')}>
              {label(carrierSats(decodedInvoice), BTC_ASSET_ID)}
            </DetailRow>
          )}
          <DetailRow label={t('sendView.arrives')}>
            {lightning ? (
              t('sendView.arrivesNow')
            ) : (
              <>
                {speed}{' '}
                <button
                  aria-expanded={showFees}
                  className="ml-1 font-medium text-brand hover:underline"
                  onClick={() => setShowFees(!showFees)}
                  type="button"
                >
                  {t('sendView.change')}
                </button>
              </>
            )}
          </DetailRow>
          {onchain && showFees && (
            <Controller
              control={control}
              name="fee_rate"
              render={({ field }) => (
                <div className="grid grid-cols-4 gap-1.5" role="group">
                  {feeRates.map((option) => (
                    <button
                      aria-pressed={field.value === option.value}
                      className={cn(
                        'flex flex-col items-center gap-0.5 rounded-lg px-2 py-2 text-xs transition-colors',
                        field.value === option.value
                          ? 'bg-surface-elevated font-medium text-brand'
                          : 'text-content-secondary hover:bg-surface-high'
                      )}
                      key={option.value}
                      onClick={() => field.onChange(option.value)}
                      type="button"
                    >
                      {option.label}
                      <span>{option.rate || 1} sat/vB</span>
                    </button>
                  ))}
                </div>
              )}
            />
          )}
          {onchain && showFees && feeRate === 'custom' && (
            <label className="flex items-center justify-between gap-3 text-sm text-content-secondary">
              {t('withdrawModal.form.fees.customLabel')}
              <input
                className="w-24 rounded-lg bg-surface-high px-3 py-2 text-right text-content-primary focus:outline-2 focus:outline-ring"
                min={1}
                onChange={(event) => setCustomFee(parseInt(event.target.value))}
                step={1}
                type="number"
                value={Number.isFinite(customFee) ? customFee : ''}
              />
            </label>
          )}
          <DetailRow label={t('sendView.fee')}>
            {lightning
              ? t('sendView.feeLightning')
              : fee !== undefined
                ? t('sendView.about', { amount: label(fee, BTC_ASSET_ID) })
                : t('sendView.feeRgb', { rate })}
          </DetailRow>
          {fee !== undefined && amountRaw > 0 && (
            <>
              <div className="h-px bg-divider/20" />
              <DetailRow label={t('sendView.total')} strong>
                {t('sendView.about', { amount: label(amountRaw + fee) })}
              </DetailRow>
            </>
          )}
        </dl>
      )}

      {rgb && decodedRgbInvoice?.recipient_type === 'Witness' && (
        <div>
          <label
            className="mb-2 block text-sm text-content-secondary"
            htmlFor="send-witness"
          >
            {t('sendView.witness')}
          </label>
          <Controller
            control={control}
            name="witness_amount_sat"
            render={({ field }) => (
              <input
                className={inputClass}
                id="send-witness"
                inputMode="numeric"
                onChange={(event) => {
                  const value = event.target.value.replace(/[^\d]/g, '')
                  field.onChange(value ? parseInt(value, 10) : '')
                }}
                type="text"
                value={field.value || ''}
              />
            )}
            rules={{
              min: {
                message: t('withdrawModal.form.witness.errors.min'),
                value: 512,
              },
              required: t('withdrawModal.form.witness.errors.required'),
            }}
          />
          {errors.witness_amount_sat && (
            <p className="mt-2 text-sm text-status-danger" role="alert">
              {errors.witness_amount_sat.message}
            </p>
          )}
        </div>
      )}

      {((lightning && decodedInvoice) || (rgb && decodedRgbInvoice)) && (
        <details className="group rounded-xl bg-surface-overlay/60 px-4 py-3">
          <summary className="cursor-pointer list-none text-sm text-content-secondary hover:text-content-primary">
            <span className="flex items-center justify-between gap-2">
              {t('receiveView.details')}
              <Icon
                className="transition-transform group-open:rotate-180"
                name="expand_more"
                size="sm"
              />
            </span>
          </summary>
          <dl className="mt-3 flex flex-col gap-3">
            {lightning && decodedInvoice && (
              <LightningInvoiceDetails decodedInvoice={decodedInvoice} />
            )}
            {rgb && decodedRgbInvoice && (
              <RGBInvoiceDetails decodedRgbInvoice={decodedRgbInvoice} />
            )}
          </dl>
          {rgb && (
            <Controller
              control={control}
              name="donation"
              render={({ field }) => (
                <label className="mt-4 flex items-start justify-between gap-4 text-sm">
                  <span>
                    <span className="block text-content-primary">
                      {t('withdrawModal.form.donation.label')}
                    </span>
                    <span className="mt-0.5 block text-xs text-content-secondary">
                      {t('withdrawModal.form.donation.description')}
                    </span>
                  </span>
                  <input
                    checked={!!field.value}
                    className="mt-1 size-4 accent-primary"
                    onChange={(event) => field.onChange(event.target.checked)}
                    type="checkbox"
                  />
                </label>
              )}
            />
          )}
        </details>
      )}
    </form>
  )
}

export { WithdrawForm }
