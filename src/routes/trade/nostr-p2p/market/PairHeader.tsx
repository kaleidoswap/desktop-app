import { ShieldAlert, ShieldCheck } from 'lucide-react'

import type { RegistryNote } from '../api'
import { fmtPrice, short } from '../format'
import { AssetMark } from './AssetSelect'
import { useTr } from './hooks'
import { Picker } from './Picker'
import { Pill } from './ui'

export interface MarketInfo {
  asset_id: string
  ticker: string
  precision: number
  orders: number
  verified: boolean
  impersonates: string | null
}

interface Props {
  markets: MarketInfo[]
  selected: string | null
  onSelect: (id: string) => void
  registry?: RegistryNote | null
}

export function PairHeader({ markets, selected, onSelect, registry }: Props) {
  const tr = useTr()
  const market = markets.find((item) => item.asset_id === selected)
  if (!market) return null

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
      <AssetMark
        asset={{ assetId: market.asset_id, ticker: market.ticker }}
        size={28}
      />
      <Picker
        className="min-w-0 max-w-full"
        label={tr('header.market', 'Market')}
        onChange={onSelect}
        options={markets.map((item) => ({
          keywords: item.asset_id,
          leading: (
            <AssetMark
              asset={{ assetId: item.asset_id, ticker: item.ticker }}
              size={24}
            />
          ),
          subtitle: short(item.asset_id, 8),
          title: `${item.ticker} / BTC`,
          value: item.asset_id,
        }))}
        searchFrom={6}
        searchPlaceholder={tr('header.search', 'Ticker or asset ID')}
        value={market.asset_id}
        variant="market"
      />
      <span title={market.asset_id}>
        {market.impersonates ? (
          <Pill tone="danger">
            <ShieldAlert aria-hidden size={13} />
            {tr('header.imitation', 'Possible imitation of {{name}}', {
              name: market.impersonates,
            })}
          </Pill>
        ) : market.verified ? (
          <Pill tone="success">
            <ShieldCheck aria-hidden size={13} />
            {tr('header.verified', 'Verified asset')}
          </Pill>
        ) : (
          <Pill tone="warning">
            <ShieldAlert aria-hidden size={13} />
            {tr('header.unverified', 'Unverified asset')}
          </Pill>
        )}
      </span>
      {registry?.ticker_differs ? (
        <Pill tone="warning">
          {tr('header.regDiffers', 'Registry lists it as {{ticker}}', {
            ticker: registry.ticker_differs,
          })}
        </Pill>
      ) : registry && registry.same_ticker_listed > 0 ? (
        <Pill tone="warning">
          {tr('header.regSame', 'Same ticker elsewhere: {{n}}', {
            n: registry.same_ticker_listed,
          })}
        </Pill>
      ) : null}
    </div>
  )
}

export function MarketStats({
  bestBid,
  bestAsk,
  last,
  ticker,
}: {
  bestBid?: number
  bestAsk?: number
  last?: number
  ticker: string
}) {
  const tr = useTr()
  const rows: [string, string, string?][] = [
    [
      tr('header.buyFrom', 'Buy from'),
      bestAsk === undefined ? '–' : `${fmtPrice(bestAsk)} sat`,
      bestAsk === undefined ? undefined : 'text-status-danger',
    ],
    [
      tr('header.sellAt', 'Sell at'),
      bestBid === undefined ? '–' : `${fmtPrice(bestBid)} sat`,
      bestBid === undefined ? undefined : 'text-status-success',
    ],
    ['1 BTC', bestAsk ? `${fmtPrice(1e8 / bestAsk)} ${ticker}` : '–'],
    [
      tr('header.lastOwn', 'Your last trade'),
      last === undefined ? '–' : `${fmtPrice(last)} sat`,
    ],
  ]
  return (
    <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
      {rows.map(([label, value, toneClass]) => (
        <div key={label}>
          <dt className="text-caption text-content-secondary">{label}</dt>
          <dd className={`font-semibold tabular-nums ${toneClass ?? ''}`}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
