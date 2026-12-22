import { Button, Card, CardDescription, CardHeader } from 'kaleido-ui'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { fmtSats } from '../trade/nostr-p2p/format'

export interface HomeAsset {
  id: string
  label: string
  amount: string
}

export interface HomeModel {
  totalSats: number | null
  onchainSats: number | null
  lightningSats: number | null
  coloredSats: number | null
  assets: HomeAsset[]
  activeTrades: number
  openOffers: number
  loading: boolean
  nodeConnected: boolean
  canMove: boolean
  lightningEmpty: boolean
}

function Amount({
  label,
  sats,
  loading,
}: {
  label: string
  sats: number | null
  loading: boolean
}) {
  return (
    <div className="rounded-xl border border-divider/30 bg-surface-overlay px-4 py-3">
      <p className="text-xs text-content-secondary">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-content-primary">
        {loading ? '…' : sats == null ? '—' : `${fmtSats(sats)} sats`}
      </p>
    </div>
  )
}

export function HomeView({
  model,
  walletTo,
  onSwap,
  onReceive,
  onSend,
  onMove,
  lightning,
}: {
  model: HomeModel
  walletTo: string
  onSwap: () => void
  onReceive: () => void
  onSend: () => void
  onMove: () => void
  lightning?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold text-content-primary">
          {t('ia.home')}
        </h1>
        <p className="mt-1 text-sm text-content-secondary">
          {t('ia.crossProfile')}
        </p>
      </div>
      <Card>
        <CardHeader>
          <h2 className="text-subhead font-bold">{t('ia.bitcoin')}</h2>
          <CardDescription>
            {model.loading
              ? t('common.loading')
              : model.totalSats == null
                ? '—'
                : `${fmtSats(model.totalSats)} sats`}
          </CardDescription>
        </CardHeader>
        <div className="grid gap-3 px-6 pb-6 sm:grid-cols-3">
          <Amount
            label={t('ia.onchain')}
            loading={model.loading}
            sats={model.onchainSats}
          />
          <Amount
            label={t('ia.lightning')}
            loading={model.loading && model.nodeConnected}
            sats={model.nodeConnected ? model.lightningSats : null}
          />
          <Amount
            label={t('ia.coloredSats')}
            loading={model.loading && model.nodeConnected}
            sats={model.nodeConnected ? model.coloredSats : null}
          />
        </div>
      </Card>
      {model.lightningEmpty &&
        model.onchainSats != null &&
        model.onchainSats > 0 && (
          <Card role="status">
            <CardHeader>
              <h2 className="text-subhead font-bold">{t('ia.noNodeFunds')}</h2>
              <CardDescription>{t('ia.moveFundsBody')}</CardDescription>
            </CardHeader>
            {model.canMove && (
              <div className="px-6 pb-6">
                <Button onClick={onMove} type="button">
                  {t('ia.moveFunds')}
                </Button>
              </div>
            )}
          </Card>
        )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={onSwap} type="button">
          {t('ia.swap')}
        </Button>
        <Button onClick={onReceive} type="button" variant="surface">
          {t('ia.receive')}
        </Button>
        <Button onClick={onSend} type="button" variant="surface">
          {t('ia.send')}
        </Button>
        <Button asChild variant="quiet">
          <Link to={walletTo}>{t('ia.walletDetails')}</Link>
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="text-subhead font-bold">{t('ia.activeTrades')}</h2>
            <CardDescription>
              {model.activeTrades > 0
                ? String(model.activeTrades)
                : t('ia.noTrades')}
            </CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <h2 className="text-subhead font-bold">{t('ia.openOffers')}</h2>
            <CardDescription>
              {model.openOffers > 0
                ? String(model.openOffers)
                : t('ia.noOffers')}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
      {model.assets.length > 0 && (
        <Card>
          <CardHeader>
            <h2 className="text-subhead font-bold">{t('ia.rgbAssets')}</h2>
          </CardHeader>
          <ul className="space-y-2 px-6 pb-6">
            {model.assets.map((asset) => (
              <li
                className="flex items-center justify-between gap-3 text-sm"
                key={asset.id}
              >
                <span className="text-content-primary">{asset.label}</span>
                <span className="tabular-nums text-content-secondary">
                  {asset.amount}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {lightning}
    </section>
  )
}
