import { Button, Icon, type IconName } from 'kaleido-ui'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { useBitcoinPrice } from '../../hooks/useBitcoinPrice'
import { useSettings } from '../../hooks/useSettings'
import { formatBitcoinAmount } from '../../helpers/number'
import { fmtUnits } from '../../routes/trade/nostr-p2p/format'
import { AssetIcon } from './AssetIcon'
import type { Movement } from './movements'
import { RouteBadge } from './RouteBadge'

export interface WalletViewAsset {
  id: string
  ticker: string
  name?: string
  iconTicker: string
  precision: number
  /** `null` could not be read, `undefined` is still loading. */
  lightning?: number | null
  onchain?: number | null
  pending?: number
  onDetails?: () => void
}

export interface WalletViewModel {
  loading: boolean
  /** Whether a Lightning node belongs to this wallet. */
  hasLightning: boolean
  /** `null` could not be read. */
  lightningSats: number | null
  /** Part of `lightningSats` in channels that cannot pay yet. */
  lightningOpeningSats?: number
  /** The largest single Lightning payment. */
  lightningLimitSats?: number
  onchainSats: number | null
  heldWithAssets: number
  incomingSats: number
  /** The on-chain wallet with its own recovery phrase. Its ready sats are part of `onchainSats`. */
  separate: {
    state: 'none' | 'loading' | 'unavailable' | 'ready'
    sats: number
  }
  assets: WalletViewAsset[]
  assetsState: 'loading' | 'ready' | 'unavailable'
  movements: Movement[] | null
}

const MOVEMENT_ICON: Record<Movement['kind'], IconName> = {
  received: 'south_west',
  sent: 'north_east',
  swapped: 'swap_horiz',
}

const card = 'rounded-2xl bg-surface-card p-5 sm:p-6'

export function WalletView({
  model,
  notice,
  panels,
  onAddAsset,
  onMove,
  onReceive,
  onSend,
  onSwap,
  activityTo,
  enableLightningTo,
  separateWallet,
}: {
  model: WalletViewModel
  notice?: ReactNode
  /** Node and market summaries, between the balance and the assets. */
  panels?: ReactNode
  onAddAsset: () => void
  onMove?: () => void
  onReceive: () => void
  onSend: () => void
  onSwap: () => void
  activityTo: string
  enableLightningTo: string
  separateWallet?: { to: string; onClick?: () => void }
}) {
  const { t, i18n } = useTranslation()
  const { bitcoinUnit } = useSettings()
  const { formatFiat } = useBitcoinPrice()
  const unit = bitcoinUnit === 'SAT' ? 'sats' : bitcoinUnit
  const btc = (sats: number) => formatBitcoinAmount(sats, bitcoinUnit)
  const { lightningSats, onchainSats, hasLightning } = model
  const opening = model.lightningOpeningSats ?? 0
  const limit = model.lightningLimitSats ?? 0
  const limited = limit > 0 && limit < (lightningSats ?? 0) * 0.9
  // A total that silently leaves out a balance we could not read would be wrong.
  const total =
    onchainSats == null || (hasLightning && lightningSats == null)
      ? null
      : onchainSats + (lightningSats ?? 0)
  const price = formatFiat(1e8)
  const fiat = total == null || model.loading ? null : formatFiat(total)

  const assetName = (id: string | null | undefined) =>
    id ? (model.assets.find((a) => a.id === id)?.ticker ?? id) : 'Bitcoin'
  const movementAmount = (movement: Movement) => {
    const sign = movement.kind === 'sent' ? '−' : '+'
    if (!movement.assetId) return `${sign}${btc(movement.amount)} ${unit}`
    const asset = model.assets.find((a) => a.id === movement.assetId)
    // Without the precision the raw number could be off by orders of magnitude.
    return asset
      ? `${sign}${fmtUnits(movement.amount, asset.precision)} ${asset.ticker}`
      : '—'
  }
  const when = (at: number) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      month: 'short',
    }).format(at * 1000)

  const Sats = ({ value }: { value: number | null }) =>
    model.loading ? (
      <span
        aria-label={t('common.loading')}
        className="block h-8 w-36 animate-pulse rounded-lg bg-surface-high"
        role="status"
      />
    ) : (
      <span className="flex items-baseline gap-1.5 text-2xl font-bold tabular-nums text-content-primary">
        {value == null ? '—' : btc(value)}
        <span className="text-sm font-normal text-content-secondary">
          {unit}
        </span>
      </span>
    )

  const assetTotal = (asset: WalletViewAsset) =>
    asset.onchain == null || (hasLightning && asset.lightning == null)
      ? null
      : asset.onchain + (asset.lightning ?? 0)

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      {notice}
      <section aria-labelledby="wallet-bitcoin" className={card}>
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <h2
              className="text-sm font-normal text-content-secondary"
              id="wallet-bitcoin"
            >
              {t('walletView.yourBitcoin')}
            </h2>
            {model.loading ? (
              <span
                aria-hidden
                className="mt-2 block h-11 w-64 animate-pulse rounded-lg bg-surface-overlay"
              />
            ) : (
              <p className="mt-1 text-4xl font-bold tabular-nums text-content-primary sm:text-5xl">
                {total == null ? '—' : btc(total)}{' '}
                <span className="text-xl">{unit}</span>
              </p>
            )}
            <p className="mt-1 min-h-6 text-content-secondary">
              {fiat && `≈ ${fiat}`}
              {model.incomingSats > 0 && (
                <span className="ml-2 text-status-warning">
                  {t('walletView.incoming', {
                    amount: `${btc(model.incomingSats)} ${unit}`,
                  })}
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Button
              onClick={onReceive}
              type="button"
              variant={notice ? 'surface' : 'default'}
            >
              <Icon name="south_west" size="sm" />
              {t('ia.receive')}
            </Button>
            <Button onClick={onSend} type="button" variant="surface">
              <Icon name="north_east" size="sm" />
              {t('ia.send')}
            </Button>
            <Button onClick={onSwap} type="button" variant="surface">
              <Icon name="swap_horiz" size="sm" />
              {t('ia.swap')}
            </Button>
          </div>
        </div>

        <div className="mt-6 grid items-stretch gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <div className="flex flex-col gap-2.5 rounded-xl bg-surface-overlay p-5">
            <div className="flex items-center justify-between gap-3">
              <RouteBadge route="lightning" />
              <span className="text-right text-sm text-content-secondary">
                {t('walletView.lightningSpeed')}
              </span>
            </div>
            {hasLightning ? (
              <>
                <Sats value={lightningSats} />
                <p
                  className={`text-sm ${opening > 0 ? 'text-status-warning' : 'text-content-secondary'}`}
                >
                  {opening > 0
                    ? t('walletView.incoming', {
                        amount: `${btc(opening)} ${unit}`,
                      })
                    : limited
                      ? `${t('ux.paymentLimit')}: ${btc(limit)} ${unit}`
                      : t('walletView.lightningUse')}
                </p>
              </>
            ) : (
              <>
                <p className="text-sm text-content-secondary">
                  {t('walletView.lightningOff')}
                </p>
                <Button asChild className="w-fit" size="sm" variant="surface">
                  <Link to={enableLightningTo}>{t('ia.enableLightning')}</Link>
                </Button>
              </>
            )}
          </div>
          {onMove ? (
            <button
              className="flex min-w-24 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-brand transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring lg:flex-col"
              onClick={onMove}
              type="button"
            >
              <Icon name="swap_horiz" size="md" />
              {t('walletView.move')}
            </button>
          ) : (
            <span />
          )}
          <div className="flex flex-col gap-2.5 rounded-xl bg-surface-overlay p-5">
            <div className="flex items-center justify-between gap-3">
              <RouteBadge route="onchain" />
              <span className="text-right text-sm text-content-secondary">
                {t('walletView.onchainSpeed')}
              </span>
            </div>
            <Sats value={onchainSats} />
            <p className="text-sm text-content-secondary">
              {model.heldWithAssets > 0
                ? t('walletView.heldWithAssets', {
                    amount: btc(model.heldWithAssets),
                  })
                : t('walletView.onchainUse')}
            </p>
            {separateWallet && (
              <p className="text-sm text-content-secondary">
                {model.separate.state === 'loading'
                  ? `${t('walletView.separateLoading')} `
                  : model.separate.state === 'unavailable'
                    ? `${t('walletView.separateUnavailable')} `
                    : model.separate.sats > 0
                      ? `${t('walletView.separate', { amount: btc(model.separate.sats) })} `
                      : null}
                <Link
                  className="font-medium text-brand hover:underline"
                  onClick={separateWallet.onClick}
                  to={separateWallet.to}
                >
                  {t(
                    model.separate.state === 'loading' ||
                      model.separate.state === 'unavailable' ||
                      model.separate.sats > 0
                      ? 'walletView.manageOnchain'
                      : 'walletView.separateWallet'
                  )}
                </Link>
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        {panels}
        <section aria-labelledby="wallet-assets" className={card}>
          <div className="flex items-center justify-between gap-3">
            <h2
              className="text-lg font-bold text-content-primary"
              id="wallet-assets"
            >
              {t('walletView.otherAssets')}
            </h2>
            {price && (
              <span className="text-sm tabular-nums text-content-secondary">
                1 BTC = {price}
              </span>
            )}
          </div>
          {model.assetsState === 'loading' ? (
            <p className="mt-4 text-sm text-content-secondary" role="status">
              {t('common.loading')}
            </p>
          ) : model.assetsState === 'unavailable' ? (
            <p className="mt-4 text-sm text-content-secondary">
              {t('ux.dataUnavailable')}
            </p>
          ) : model.assets.length === 0 ? (
            <p className="mt-3 text-sm text-content-secondary">
              {t('walletView.noAssets')}
            </p>
          ) : (
            <ul className="mt-3 flex flex-col gap-1">
              {model.assets.map((asset) => {
                const sum = assetTotal(asset)
                const show = (n: number) => fmtUnits(n, asset.precision)
                const loading =
                  asset.onchain === undefined && asset.lightning === undefined
                const row = (
                  <>
                    <AssetIcon ticker={asset.iconTicker} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-content-primary">
                        {asset.ticker}
                      </span>
                      <span className="block truncate text-sm text-content-secondary">
                        {hasLightning && sum != null
                          ? t('walletView.assetSplit', {
                              lightning: show(asset.lightning ?? 0),
                              onchain: show(asset.onchain ?? 0),
                            })
                          : asset.name}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block font-semibold tabular-nums text-content-primary">
                        {loading ? '…' : sum == null ? '—' : show(sum)}
                      </span>
                      {!!asset.pending && (
                        <span className="block text-sm text-status-warning">
                          {t('walletView.incoming', {
                            amount: show(asset.pending),
                          })}
                        </span>
                      )}
                    </span>
                  </>
                )
                const rowClass =
                  '-mx-2 flex w-[calc(100%+1rem)] items-center gap-3.5 rounded-xl px-2 py-2 text-left'
                return (
                  <li key={asset.id}>
                    {asset.onDetails ? (
                      <button
                        className={`${rowClass} transition-colors hover:bg-surface-overlay`}
                        onClick={asset.onDetails}
                        type="button"
                      >
                        {row}
                      </button>
                    ) : (
                      <div className={rowClass}>{row}</div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          <button
            className="mt-4 text-sm font-medium text-brand hover:underline"
            onClick={onAddAsset}
            type="button"
          >
            {t('walletView.addAsset')}
          </button>
        </section>

        <section aria-labelledby="wallet-movements" className={card}>
          <div className="flex items-center justify-between gap-3">
            <h2
              className="text-lg font-bold text-content-primary"
              id="wallet-movements"
            >
              {t('walletView.recent')}
            </h2>
            <Link
              className="text-sm font-medium text-brand hover:underline"
              to={activityTo}
            >
              {t('walletView.seeAll')}
            </Link>
          </div>
          {model.movements === null ? (
            <p className="mt-4 text-sm text-content-secondary" role="status">
              {t('common.loading')}
            </p>
          ) : model.movements.length === 0 ? (
            <p className="mt-3 text-sm text-content-secondary">
              {t('walletView.noMovements')}
            </p>
          ) : (
            <ul className="mt-4 flex flex-col gap-5">
              {model.movements.map((movement) => (
                <li className="flex items-center gap-3.5" key={movement.id}>
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-overlay">
                    <Icon name={MOVEMENT_ICON[movement.kind]} size="sm" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-content-primary">
                      {movement.kind === 'swapped'
                        ? t('walletView.swapped', {
                            from: assetName(movement.fromAssetId),
                            to: assetName(movement.assetId),
                          })
                        : t(`walletView.${movement.kind}`)}
                    </span>
                    <span className="block text-sm text-content-secondary">
                      {movement.pending || !movement.at
                        ? t('walletView.confirming')
                        : when(movement.at)}
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1.5">
                    <span className="font-semibold tabular-nums text-content-primary">
                      {movementAmount(movement)}
                    </span>
                    <RouteBadge route={movement.route} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
