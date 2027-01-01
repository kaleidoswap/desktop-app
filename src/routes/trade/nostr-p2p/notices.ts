import { useEffect, useRef } from 'react'

import type { Order, Trade, TradeStatus } from './api'
import { tradeSettlement } from './costs'

export type MakerNoticeKind = 'started' | 'settled'

export interface MakerNotice {
  id: string
  kind: MakerNoticeKind
}

interface Snap {
  trades: Map<string, TradeStatus>
  orders: Map<string, string>
  /** Offers already announced as taken: orders and trades are polled apart, so both report it. */
  started: Set<string>
}

/** A trade that has started and has neither settled nor failed. */
export const inFlight = (t: Trade) =>
  t.status === 'negotiating' || t.status === 'broadcast'

const tradeKey = (t: Trade) => `${t.role}:${t.id}`

/**
 * Maker-side changes since the previous poll. The first snapshot is silent so
 * opening the page does not announce trades that already happened.
 */
export function makerNotices(
  prev: Snap | null,
  trades: readonly Trade[],
  orders: readonly Order[]
): { next: Snap; events: MakerNotice[] } {
  const next: Snap = {
    orders: new Map(
      orders
        .filter((o) => o.mine)
        .map((o) => [o.order_id, o.state ?? ''] as const)
    ),
    started: new Set(prev?.started),
    trades: new Map(
      trades
        .filter((t) => t.role === 'maker')
        .map((t) => [tradeKey(t), t.status] as const)
    ),
  }
  const { started } = next
  if (!prev) {
    for (const [id, state] of next.orders)
      if (state === 'matching') started.add(id)
    for (const t of trades)
      if (t.role === 'maker' && inFlight(t)) started.add(t.id)
    return { events: [], next }
  }

  const events: MakerNotice[] = []
  for (const [id, state] of next.orders) {
    const before = prev.orders.get(id)
    if (
      before &&
      before !== 'matching' &&
      state === 'matching' &&
      !started.has(id)
    ) {
      started.add(id)
      events.push({ id, kind: 'started' })
    }
  }
  for (const t of trades) {
    if (t.role !== 'maker') continue
    const before = prev.trades.get(tradeKey(t))
    if (before === t.status) continue
    if (inFlight(t) && !started.has(t.id)) {
      started.add(t.id)
      events.push({ id: t.id, kind: 'started' })
    }
    if (t.status === 'settled' && before !== 'settled')
      events.push({ id: t.id, kind: 'settled' })
  }
  return { events, next }
}

/** Announce maker-side changes after the first poll. `onEvent` may change. */
export function useMakerNotices(
  trades: readonly Trade[] | undefined,
  orders: readonly Order[] | undefined,
  onEvent: (event: MakerNotice) => void
) {
  const snap = useRef<Snap | null>(null)
  const onEventRef = useRef(onEvent)
  onEventRef.current = onEvent
  useEffect(() => {
    if (!trades || !orders) return
    const { events, next } = makerNotices(snap.current, trades, orders)
    snap.current = next
    for (const event of events) onEventRef.current(event)
  }, [trades, orders])
}

/** Sats from settled buys that stay in this wallet with the RGB asset. */
export function heldWithAssets(trades: readonly Trade[]): {
  sat: number
  incomplete: boolean
} {
  let sat = 0
  let incomplete = false
  for (const t of trades) {
    if (t.status !== 'settled') continue
    const settlement = tradeSettlement(t)
    if (!settlement.youFundRgb) continue
    if (settlement.retainedSat === null) {
      incomplete = true
      continue
    }
    sat += settlement.retainedSat
  }
  return { incomplete, sat }
}
