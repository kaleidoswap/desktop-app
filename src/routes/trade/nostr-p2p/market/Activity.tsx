import { NostrParticipants } from '../NostrParticipants'
import { Trash2, Wallet } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'react-toastify'

import { marketApi, type Balance, type Order, type Trade } from '../api'
import { makerSettlement, tradeSettlement } from '../costs'
import {
  ago,
  fmtPrice,
  fmtSats,
  fmtTradeAmount,
  fmtUnits,
  short,
  tickerOf,
  timeLeft,
  tradePrecision,
  type PrecisionSource,
} from '../format'

import { inFlight } from '../notices'

import { CostBreakdown } from './CostBreakdown'
import { useTr } from './hooks'
import { SwapSteps } from './SwapSteps'
import { EmptyState, Panel, Pill, cx, type Tone } from './ui'

type Tab = 'all' | 'orders' | 'trades' | 'balances'

const TAB_KEY = 'p2p-trade.activity'

const RECENT_TRADES = 5

const savedTab = (): Tab => {
  try {
    const value = localStorage.getItem(TAB_KEY)
    return value === 'orders' || value === 'trades' || value === 'balances'
      ? value
      : 'all'
  } catch {
    return 'all'
  }
}

interface Props {
  expectedNpub?: string
  orders: Order[]
  trades: Trade[]
  balance: Balance | undefined
  /** Assets already on screen, for trades whose daemon did not send `precision`. */
  knownPrecision?: readonly PrecisionSource[]
  /** True until that list has been read once, so an empty state is not shown early. */
  ordersLoading?: boolean
  tradesLoading?: boolean
  onChanged: () => void
  onOpenFunds?: () => void
  initialTab?: Tab
  /** Changes when a maker notice asks to show trades. */
  focusTrades?: number
}

export function Activity({
  expectedNpub,
  orders,
  trades,
  balance,
  knownPrecision = [],
  ordersLoading = false,
  tradesLoading = false,
  onChanged,
  onOpenFunds,
  initialTab = 'all',
  focusTrades = 0,
}: Props) {
  const tr = useTr()
  const [tab, setTab] = useState<Tab>(
    initialTab === 'all' ? savedTab() : initialTab
  )
  const chooseTab = (next: Tab) => {
    setTab(next)
    try {
      localStorage.setItem(TAB_KEY, next)
    } catch {
      // The tab is still selected for this visit.
    }
  }
  const [seenFocus, setSeenFocus] = useState(focusTrades)
  if (focusTrades !== seenFocus) {
    setSeenFocus(focusTrades)
    if (focusTrades > 0) chooseTab('trades')
  }
  const live = orders.filter(
    (o) => o.state === 'open' || o.state === 'matching'
  )

  // A taken offer is already listed as its trade.
  const takenIds = new Set(
    trades.filter((t) => t.role === 'maker' && inFlight(t)).map((t) => t.id)
  )
  const untaken = live.filter((o) => !takenIds.has(o.order_id))

  const cancel = async (id: string) => {
    try {
      await marketApi.cancel(id, expectedNpub)
      toast.success(tr('activity.cancelled', 'Order cancelled'))
      onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }

  const tabs: [Tab, string, number?][] = [
    ['all', tr('activity.all', 'All')],
    ['orders', tr('activity.orders', 'Open orders'), live.length],
    ['trades', tr('activity.trades', 'Trades'), trades.length],
    ['balances', tr('activity.balances', 'Balances')],
  ]

  const orderTone = (s: string | null): [Tone, string] =>
    s === 'matching'
      ? ['info', tr('activity.matching', 'Negotiating')]
      : s === 'open'
        ? ['success', tr('activity.open', 'Open')]
        : ['muted', s ?? '–']

  const tradeTone = (t: Trade): [Tone, string] =>
    t.status === 'settled'
      ? ['success', tr('activity.settled', 'Settled')]
      : t.status === 'broadcast'
        ? [
            'warning',
            t.required > 0
              ? tr('activity.confirming', 'Confirming {{have}}/{{need}}', {
                  have: t.confirmations,
                  need: t.required,
                })
              : tr('activity.confirmingPlain', 'Confirming'),
          ]
        : t.status === 'failed'
          ? ['danger', tr('activity.failed', 'Failed')]
          : ['info', tr('activity.inProgress', 'In progress')]

  const tradeSide = (t: Trade) =>
    t.status === 'settled'
      ? t.side === 'buy'
        ? tr('activity.bought', 'Bought')
        : tr('activity.sold', 'Sold')
      : t.side === 'buy'
        ? tr('activity.buy', 'Buy')
        : tr('activity.sell', 'Sell')

  const tradeAmount = (t: Trade) => {
    const precision = tradePrecision(t, knownPrecision)
    return {
      precision,
      text: `${fmtTradeAmount(t.amount, precision)} ${tickerOf(t)}`,
    }
  }

  return (
    <Panel
      className="flex flex-col gap-3"
      label={tr('activity.title', 'Your orders & trades')}
    >
      <header className="flex items-baseline justify-between gap-3">
        <h2 className="text-subhead font-medium text-content-primary">
          {tr('activity.title', 'Your orders & trades')}
        </h2>
        <span className="text-tiny text-content-tertiary">
          {tr('activity.local', 'On this wallet')}
        </span>
      </header>
      <div
        className="flex h-10 shrink-0 items-center gap-1 self-start overflow-anchor-none rounded-xl bg-surface-inset p-1"
        role="tablist"
      >
        {tabs.map(([id, label, n]) => (
          <button
            aria-selected={tab === id}
            className={cx(
              'inline-flex h-8 items-center rounded-lg px-3 text-caption font-medium transition-colors',
              tab === id
                ? 'bg-surface-base text-content-primary ring-1 ring-content-primary/30'
                : 'text-content-secondary hover:text-content-primary'
            )}
            key={id}
            onClick={() => chooseTab(id)}
            role="tab"
            type="button"
          >
            {label}
            {n ? (
              <span className="ml-1.5 tabular-nums text-content-tertiary">
                {n}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {((tab === 'orders' && ordersLoading) ||
        (tab === 'trades' && tradesLoading) ||
        (tab === 'all' && (ordersLoading || tradesLoading))) && (
        <p className="px-2 py-6 text-center text-caption text-content-tertiary">
          {tr('activity.loading', 'Loading your activity…')}
        </p>
      )}

      {!ordersLoading &&
        !tradesLoading &&
        tab === 'all' &&
        (untaken.length + trades.length === 0 ? (
          <EmptyState
            description={tr(
              'activity.noTradesBody',
              'Your swaps show up here as soon as they start.'
            )}
            title={tr('activity.nothing', 'No offers or trades yet')}
          />
        ) : (
          <ul className="flex flex-col divide-y divide-divider/15">
            {untaken.map((o) => {
              const [tone, label] = orderTone(o.state)
              return (
                <Row
                  action={
                    o.state === 'open' ? (
                      <RowButton
                        label={tr('activity.cancel', 'Cancel order')}
                        onClick={() => void cancel(o.order_id)}
                      />
                    ) : undefined
                  }
                  amount={`${fmtUnits(o.amount, o.precision)} ${tickerOf(o)}`}
                  key={o.order_id}
                  sats={o.price_sat}
                  side={
                    o.side === 'buy'
                      ? tr('activity.buy', 'Buy')
                      : tr('activity.sell', 'Sell')
                  }
                  status={
                    <>
                      <Pill tone={tone}>{label}</Pill>
                      <span className="tabular-nums text-content-secondary">
                        {timeLeft(o.expiry)}
                      </span>
                    </>
                  }
                />
              )
            })}
            {[...trades]
              .sort((a, b) => b.ts - a.ts)
              .slice(0, RECENT_TRADES)
              .map((t) => {
                const [tone, label] = tradeTone(t)
                return (
                  <Row
                    action={
                      <RowButton
                        label={tr('activity.details', 'Details')}
                        onClick={() => chooseTab('trades')}
                      />
                    }
                    amount={tradeAmount(t).text}
                    key={`${t.id}-${t.role}`}
                    sats={t.price_sat}
                    side={tradeSide(t)}
                    status={
                      <>
                        <Pill tone={tone}>{label}</Pill>
                        <span className="text-content-secondary">
                          {ago(t.ts)}
                        </span>
                      </>
                    }
                  />
                )
              })}
          </ul>
        ))}

      {!ordersLoading &&
        tab === 'orders' &&
        (live.length === 0 ? (
          <EmptyState
            description={tr(
              'activity.noOrdersBody',
              'Place a limit order and it rests here until someone takes it.'
            )}
            title={tr('activity.noOrders', 'No open orders')}
          />
        ) : (
          <ul className="flex flex-col gap-1">
            {live.map((o) => {
              const [tone, label] = orderTone(o.state)
              return (
                <li
                  className="flex flex-col gap-2 rounded-xl bg-surface-inset px-3 py-2.5 text-caption"
                  key={o.order_id}
                >
                  <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3">
                    <Pill tone={o.side === 'buy' ? 'success' : 'danger'}>
                      {o.side === 'buy'
                        ? tr('activity.buy', 'Buy')
                        : tr('activity.sell', 'Sell')}
                    </Pill>
                    <span className="truncate tabular-nums text-content-primary">
                      {fmtUnits(o.amount, o.precision)} {tickerOf(o)}{' '}
                      <span className="text-content-tertiary">
                        @ {fmtPrice(o.unit_price)}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Pill tone={tone}>{label}</Pill>
                      <span className="tabular-nums text-content-tertiary">
                        {timeLeft(o.expiry)}
                      </span>
                    </span>
                    {o.state === 'open' ? (
                      <button
                        aria-label={tr('activity.cancel', 'Cancel order')}
                        className="rounded-lg p-1.5 text-content-tertiary transition-colors hover:bg-status-danger-subtle hover:text-status-danger"
                        onClick={() => void cancel(o.order_id)}
                        title={tr('activity.cancel', 'Cancel order')}
                        type="button"
                      >
                        <Trash2 size={14} />
                      </button>
                    ) : (
                      <span className="w-7" />
                    )}
                  </div>
                  <NostrParticipants makers={[o.maker_npub ?? o.maker]} />
                  <CostBreakdown
                    asset={`${fmtUnits(o.amount, o.precision)} ${tickerOf(o)}`}
                    priceHint={`${fmtPrice(o.unit_price)} sats`}
                    settlement={makerSettlement(o)}
                  />
                </li>
              )
            })}
          </ul>
        ))}

      {!tradesLoading &&
        tab === 'trades' &&
        (trades.length === 0 ? (
          <EmptyState
            description={tr(
              'activity.noTradesBody',
              'Your swaps show up here as soon as they start.'
            )}
            title={tr('activity.noTrades', 'No trades yet')}
          />
        ) : (
          <ul className="flex flex-col gap-1">
            {trades.map((t) => {
              const [tone, label] = tradeTone(t)
              const amount = tradeAmount(t)
              return (
                <li
                  className={cx(
                    'flex flex-col gap-2 rounded-xl bg-surface-inset px-3 py-2.5 text-caption',
                    inFlight(t) && 'ring-1 ring-primary/30'
                  )}
                  key={`${t.id}-${t.role}`}
                >
                  <div className="flex items-center gap-3">
                    <Pill tone={t.side === 'buy' ? 'success' : 'danger'}>
                      {tradeSide(t)}
                    </Pill>
                    <span
                      className="min-w-0 flex-1 truncate font-medium tabular-nums text-content-primary"
                      title={
                        amount.precision === null
                          ? tr(
                              'activity.baseUnits',
                              'Amount in the asset’s smallest unit'
                            )
                          : undefined
                      }
                    >
                      {amount.text}{' '}
                      <span className="font-normal text-content-tertiary">
                        · {fmtSats(t.price_sat)} sats
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <Pill tone={tone}>{label}</Pill>
                      <span
                        className="text-content-tertiary"
                        title={t.txid ?? undefined}
                      >
                        {t.txid ? short(t.txid, 4) : ago(t.ts)}
                      </span>
                    </span>
                  </div>
                  <NostrParticipants
                    makers={[t.maker_npub]}
                    taker={t.taker_npub}
                  />
                  <SwapSteps trade={t} />
                  <CostBreakdown
                    asset={amount.text}
                    settlement={tradeSettlement(t)}
                  />
                </li>
              )
            })}
          </ul>
        ))}

      {tab === 'balances' && (
        <div className="flex flex-col gap-1">
          <div className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-xl bg-surface-inset px-3 py-2 text-caption">
            <span className="text-content-primary">Bitcoin</span>
            <span className="tabular-nums text-content-primary">
              {fmtSats(balance?.btc_spendable_sat ?? 0)} sats
            </span>
          </div>
          {(balance?.assets ?? []).map((a) => (
            <div
              className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-xl bg-surface-inset px-3 py-2 text-caption"
              key={a.asset_id}
            >
              <span className="text-content-primary">{a.ticker}</span>
              <span className="tabular-nums text-content-primary">
                {fmtUnits(a.spendable, a.precision)}
                {a.total !== a.spendable && (
                  <span className="ml-2 text-content-tertiary">
                    {tr('activity.inFlight', '{{n}} in flight', {
                      n: fmtUnits(a.total - a.spendable, a.precision),
                    })}
                  </span>
                )}
              </span>
            </div>
          ))}
          {onOpenFunds && (
            <button
              className="mt-1 flex items-center justify-center gap-2 rounded-xl bg-surface-raised py-2 text-caption font-medium text-content-primary hover:bg-surface-high"
              onClick={onOpenFunds}
              type="button"
            >
              <Wallet size={14} />{' '}
              {tr('activity.moveFunds', 'Move funds from your node')}
            </button>
          )}
        </div>
      )}
    </Panel>
  )
}

function Row({
  action,
  amount,
  sats,
  side,
  status,
}: {
  action?: ReactNode
  amount: string
  sats: number
  side: string
  status: ReactNode
}) {
  return (
    <li className="flex min-h-12 items-center gap-3 py-2 text-body">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="break-words font-medium text-content-primary">
          {side} {amount}
        </span>
        <span className="text-caption tabular-nums text-content-secondary">
          {fmtSats(sats)} sats
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5 text-caption">
        {status}
      </span>
      <span className="flex min-w-[8.5rem] shrink-0 justify-end">{action}</span>
    </li>
  )
}

function RowButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      className="min-h-9 justify-self-end rounded-lg bg-surface-raised px-3 text-caption font-medium text-content-primary transition-colors hover:bg-surface-high"
      onClick={onClick}
      type="button"
    >
      {label}
    </button>
  )
}
