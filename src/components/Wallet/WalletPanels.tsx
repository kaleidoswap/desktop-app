import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { useAppSelector } from '../../app/store/hooks'
import { formatBitcoinAmount } from '../../helpers/number'
import { useSettings } from '../../hooks/useSettings'
import type { Channel } from '../../slices/nodeApi/nodeApi.slice'
import type { Order, Trade } from '../../routes/trade/nostr-p2p/api'
import { needsAttention } from '../../routes/channels/list'
import {
  fmtTradeAmount,
  fmtUnits,
  tickerOf,
  tradePrecision,
} from '../../routes/trade/nostr-p2p/format'
import { summarizeChannelBalances } from '../../utils/channelBalances'

const card = 'rounded-2xl bg-surface-card p-5 sm:p-6'
const link = 'text-sm font-medium text-brand hover:underline'
const MAX_ROWS = 3

function useSats() {
  const { bitcoinUnit } = useSettings()
  const unit = bitcoinUnit === 'SAT' ? 'sats' : bitcoinUnit
  return (sats: number) => `${formatBitcoinAmount(sats, bitcoinUnit)} ${unit}`
}

export function NodePanel({
  channels,
  to,
}: {
  /** Undefined while they cannot be read. */
  channels?: Channel[]
  to: string
}) {
  const { t } = useTranslation()
  const sats = useSats()
  const reachability = useAppSelector((state) => state.node.reachability)
  const usable = channels?.filter((channel) => channel.is_usable) ?? []
  const { inboundSat, outboundSat } = summarizeChannelBalances(usable)
  const attention = channels?.filter(needsAttention).length ?? 0
  const [state, dot] =
    reachability === 'reachable'
      ? ['connected', 'bg-status-success']
      : reachability === 'unreachable'
        ? ['offline', 'bg-status-danger']
        : ['checking', 'bg-status-warning']
  const facts = [
    [
      t('marketNode.channels'),
      channels &&
        t('marketNode.countOf', {
          active: usable.length,
          total: channels.length,
        }),
    ],
    [t('lightningView.canSend'), channels && sats(outboundSat)],
    [t('lightningView.canReceive'), channels && sats(inboundSat)],
  ]
  return (
    <section aria-labelledby="wallet-node" className={card}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-content-primary" id="wallet-node">
          {t('marketNode.yourNode')}
        </h2>
        <Link className={link} to={to}>
          {t('marketNode.openNode')}
        </Link>
      </div>
      <p className="mt-2 flex items-center gap-2 text-sm text-content-primary">
        <span aria-hidden className={`size-2 rounded-full ${dot}`} />
        {t(`marketNode.${state}`)}
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-content-secondary">{label}</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-content-primary">
              {value ?? '—'}
            </dd>
          </div>
        ))}
      </dl>
      {attention > 0 && (
        <p className="mt-3 text-sm text-status-warning">
          {t('marketNode.attention', { count: attention })}
        </p>
      )}
    </section>
  )
}

export interface MarketActivity {
  orders: Order[]
  trades: Trade[]
}

export function MarketPanel({
  activity,
  heldSats,
  onOpen,
  pendingSats = 0,
  readySats,
  to,
}: {
  /** Undefined while the trading wallet is closed or could not be read. */
  activity?: MarketActivity
  heldSats?: number
  onOpen?: () => void
  /** On their way back from a swap or in from a deposit. */
  pendingSats?: number
  readySats?: number
  to: string
}) {
  const { t } = useTranslation()
  const sats = useSats()
  const side = (buy: boolean, amount: string) =>
    t(buy ? 'marketNode.buyAmount' : 'marketNode.sellAmount', { amount })
  const rows = activity && [
    ...activity.trades
      .filter(
        (trade) =>
          trade.status === 'broadcast' || trade.status === 'negotiating'
      )
      .map((trade) => ({
        hint: t('marketNode.trade'),
        id: `${trade.role}:${trade.id}`,
        sats: trade.price_sat,
        status:
          trade.status === 'broadcast'
            ? t('marketNode.confirming', {
                have: trade.confirmations,
                need: trade.required,
              })
            : t('marketNode.negotiating'),
        title: side(
          trade.side === 'buy',
          `${fmtTradeAmount(trade.amount, tradePrecision(trade))} ${tickerOf(trade)}`
        ),
      })),
    ...activity.orders
      .filter((order) => order.state === 'open')
      .map((order) => ({
        hint: t('marketNode.yourOffer'),
        id: order.order_id,
        sats: order.price_sat,
        status: t('marketNode.waiting'),
        title: side(
          order.side === 'buy',
          `${fmtUnits(order.amount, order.precision)} ${tickerOf(order)}`
        ),
      })),
  ]
  return (
    <section aria-labelledby="wallet-market" className={card}>
      <div className="flex items-center justify-between gap-3">
        <h2
          className="text-lg font-bold text-content-primary"
          id="wallet-market"
        >
          {t('marketNode.onMarket')}
        </h2>
        <Link className={link} onClick={onOpen} to={to}>
          {t('marketNode.openMarket')}
        </Link>
      </div>
      {activity && readySats !== undefined && (
        <p className="mt-2 text-sm text-content-secondary">
          {t('marketNode.ready', { amount: sats(readySats) })}
          {pendingSats > 0 &&
            ` · ${t('marketNode.pending', { amount: sats(pendingSats) })}`}
          {!!heldSats &&
            ` · ${t('marketNode.held', { amount: sats(heldSats) })}`}
        </p>
      )}
      {!rows?.length ? (
        <p className="mt-3 text-sm text-content-secondary">
          {t(rows ? 'marketNode.nothing' : 'marketNode.closed')}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col divide-y divide-divider/15">
          {rows.slice(0, MAX_ROWS).map((row) => (
            <li
              className="flex items-center justify-between gap-3 py-2.5"
              key={row.id}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium text-content-primary">
                  {row.title}
                </span>
                <span className="block text-sm text-content-secondary">
                  {row.hint}
                </span>
              </span>
              <span className="text-right">
                <span className="block font-semibold tabular-nums text-content-primary">
                  {sats(row.sats)}
                </span>
                <span className="block text-sm text-content-secondary">
                  {row.status}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
