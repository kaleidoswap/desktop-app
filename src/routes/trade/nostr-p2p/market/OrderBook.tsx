import { AlertTriangle } from 'lucide-react'
import { useMemo } from 'react'

import { NostrAvatar } from '../NostrParticipants'
import type { Order } from '../api'
import { splitBook, withDepth } from '../book'
import { fmtPrice, fmtSats, fmtUnits, short, timeLeft } from '../format'

import { useTr } from './hooks'
import { EmptyState, cx } from './ui'

interface Props {
  orders: Order[]
  ticker: string
  selectedId?: string
  onPick: (o: Order, trigger: HTMLButtonElement) => void
  /** Own orders published locally that the relay book has not echoed yet. */
  pendingRelay?: ReadonlySet<string>
  /** True until the first book read, so an empty book is not shown early. */
  loading?: boolean
}

export function OrderBook({
  orders,
  ticker,
  onPick,
  selectedId,
  pendingRelay,
  loading = false,
}: Props) {
  const tr = useTr()
  const { asks, bids } = useMemo(() => splitBook(orders), [orders])
  const askRows = useMemo(() => withDepth(asks), [asks])
  const bidRows = useMemo(() => withDepth(bids), [bids])
  const max = Math.max(1e-9, askRows.at(-1)?.cum ?? 0, bidRows.at(-1)?.cum ?? 0)

  // who is around, counted by maker rather than by order
  const makers = useMemo(() => {
    const m = new Map<string, boolean>()
    for (const o of orders) {
      if (o.mine) continue
      m.set(o.maker, (m.get(o.maker) ?? false) || !o.away)
    }
    return m
  }, [orders])
  const onlineMakers = [...makers.values()].filter(Boolean).length

  const reaching = orders.some((o) => pendingRelay?.has(o.order_id))
  const bestAsk = asks[0]?.unit_price
  const bestBid = bids[0]?.unit_price
  const both = bestAsk !== undefined && bestBid !== undefined
  const mid = both ? (bestAsk + bestBid) / 2 : (bestAsk ?? bestBid)
  const spreadPct = both && mid ? ((bestAsk - bestBid) / mid) * 100 : undefined

  const row = (r: { order: Order; cum: number }, side: 'ask' | 'bid') => {
    const o = r.order
    return (
      <li key={o.order_id}>
        <button
          aria-pressed={o.order_id === selectedId}
          className={cx(
            'group relative grid w-full grid-cols-[1.2fr_1fr_1fr] items-center gap-2 rounded-lg px-2 py-1 text-left text-caption tabular-nums transition-colors',
            !o.mine && 'hover:bg-surface-raised',
            o.mine && 'cursor-default',
            o.order_id === selectedId && 'ring-1 ring-inset ring-primary',
            o.away && 'opacity-60'
          )}
          disabled={o.mine}
          onClick={(e) => onPick(o, e.currentTarget)}
          title={
            o.mine
              ? tr('book.yours', 'Your order')
              : o.away
                ? tr(
                    'book.away',
                    'The maker has not been seen for a while and may be slow to answer'
                  )
                : side === 'ask'
                  ? tr('book.buyHere', 'Buy {{ticker}} at this price', {
                      ticker,
                    })
                  : tr('book.sellHere', 'Sell {{ticker}} at this price', {
                      ticker,
                    })
          }
          type="button"
        >
          <span
            aria-hidden
            className={cx(
              'pointer-events-none absolute inset-y-0 rounded-lg',
              side === 'ask'
                ? 'left-0 bg-status-danger-subtle'
                : 'right-0 bg-status-success-subtle'
            )}
            style={{ width: `${(r.cum / max) * 100}%` }}
          />
          <span
            className={cx(
              'relative flex items-center gap-1.5 font-medium',
              side === 'ask' ? 'text-status-danger' : 'text-status-success'
            )}
          >
            <span className="flex min-w-0 flex-col items-start">
              <strong>{fmtPrice(o.unit_price)}</strong>
              <span
                className="flex max-w-full items-center gap-1 truncate text-tiny text-content-secondary"
                title={o.maker_npub ?? o.maker}
              >
                {!o.mine && (
                  <span
                    aria-label={
                      o.away
                        ? tr('book.makerAway', 'Maker away')
                        : tr('book.makerOnline', 'Maker online')
                    }
                    className={cx(
                      'h-1.5 w-1.5 shrink-0 rounded-full',
                      o.away ? 'bg-content-tertiary' : 'bg-status-success'
                    )}
                  />
                )}
                <NostrAvatar npub={o.maker_npub ?? o.maker} size={18} />
                {short(o.maker_npub ?? o.maker, 5)}
              </span>
            </span>
            {o.mine && (
              <span className="rounded-full bg-primary/15 px-1.5 text-tiny text-primary">
                {pendingRelay?.has(o.order_id)
                  ? tr('book.youLive', 'you · live')
                  : tr('book.you', 'you')}
              </span>
            )}
            {!o.mine && o.impersonates && (
              <AlertTriangle
                aria-label={tr(
                  'book.imitation',
                  'Possible imitation of a verified asset'
                )}
                className="h-3 w-3 text-status-danger"
              />
            )}
          </span>
          <span className="relative text-right text-content-primary">
            {fmtUnits(o.amount, o.precision)}
          </span>
          <span className="relative text-right text-content-secondary">
            {fmtSats(o.price_sat)}
            <small
              className="block text-tiny text-content-secondary"
              title={tr('offers.expires', 'Expires in')}
            >
              {timeLeft(o.expiry)}
            </small>
          </span>
        </button>
      </li>
    )
  }

  return (
    <section
      aria-label={tr('book.title', 'Order book')}
      className="@container flex min-w-0 flex-col p-3 sm:p-4"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-3 px-2 pb-2">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-subhead font-medium text-content-primary">
            {tr('book.title', 'Order book')}
          </h2>
          {both && spreadPct !== undefined && (
            <span className="rounded-md bg-surface-raised px-1.5 py-0.5 text-tiny tabular-nums text-content-secondary">
              {tr('book.spread', 'spread {{pct}}%', {
                pct: spreadPct.toFixed(2),
              })}
            </span>
          )}
        </div>
        <span
          className="text-right text-caption text-content-secondary"
          title={tr(
            'book.presenceHelp',
            'A maker is online when its offers were refreshed in the last few minutes. Away makers may answer slowly.'
          )}
        >
          {makers.size > 0
            ? tr('book.makersOnline', '{{on}} of {{all}} makers online', {
                all: makers.size,
                on: onlineMakers,
              })
            : tr('book.open', '{{n}} open', { n: asks.length + bids.length })}
        </span>
      </header>
      {reaching && (
        <p className="mx-2 mb-2 rounded-lg bg-primary/10 px-2.5 py-1.5 text-tiny text-content-secondary">
          {tr(
            'book.yoursLive',
            'Your order is live on this computer. It can take a few seconds to show up for everyone else.'
          )}
        </p>
      )}
      {loading && !orders.length ? (
        <p className="px-2 py-8 text-center text-caption text-content-secondary">
          {tr('book.loading', 'Loading the order book…')}
        </p>
      ) : !orders.length ? (
        <EmptyState
          description={tr(
            'book.emptyBody',
            'Post the first order and it shows up here for everyone on the network.'
          )}
          title={tr('book.emptyTitle', 'Nobody is trading {{ticker}} yet', {
            ticker,
          })}
        />
      ) : (
        <div className="grid gap-3 @lg:grid-cols-2">
          {(['bid', 'ask'] as const).map((side) => {
            const selling = side === 'ask'
            const rows = selling ? askRows : bidRows
            return (
              <section
                className="min-w-0 rounded-xl border border-divider/20 pb-1"
                key={side}
              >
                <h3
                  className={cx(
                    'mb-2 flex items-baseline justify-between rounded-t-xl px-3 py-2 text-sm font-semibold',
                    selling
                      ? 'bg-status-danger-subtle text-status-danger'
                      : 'bg-status-success-subtle text-status-success'
                  )}
                >
                  {selling
                    ? tr('book.sellOrders', 'Sell orders')
                    : tr('book.buyOrders', 'Buy orders')}
                  <span className="tabular-nums">{rows.length}</span>
                </h3>
                <div className="grid grid-cols-[1.2fr_1fr_1fr] gap-2 px-2 pb-1 text-tiny text-content-secondary">
                  <span>{tr('book.price', 'Price (sats)')}</span>
                  <span className="text-right">
                    {tr('book.size', 'Size ({{ticker}})', { ticker })}
                  </span>
                  <span className="text-right">
                    {tr('book.total', 'Total (sats)')}
                  </span>
                </div>
                <ul className="max-h-72 overflow-y-auto px-1">
                  {rows.length ? (
                    rows.map((r) => row(r, side))
                  ) : (
                    <li className="px-2 py-3 text-caption text-content-secondary">
                      {selling
                        ? tr('book.noSellers', 'No sellers yet')
                        : tr('book.noBuyers', 'No buyers yet')}
                    </li>
                  )}
                </ul>
              </section>
            )
          })}
        </div>
      )}
      {!!orders.length && (
        <footer className="mt-auto px-2 pt-2 text-tiny text-content-secondary">
          {tr('book.foot', 'Orders fill whole. Click one to trade it.')}
        </footer>
      )}
    </section>
  )
}
