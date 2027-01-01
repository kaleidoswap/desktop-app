import { marketApi, type Balance, type Order, type Trade } from './api'

export interface TradingWalletRead {
  balance: Balance | null
  activity?: { orders: Order[]; trades: Trade[] }
  heldSats?: number
}

/** One read of the open trading wallet. Only the balance decides whether it could be read. */
export async function readTradingWallet(): Promise<TradingWalletRead> {
  const [balance, orders, trades, held] = await Promise.allSettled([
    marketApi.balance(),
    marketApi.orders(),
    marketApi.trades(),
    marketApi.heldSats(),
  ])
  return {
    activity:
      orders.status === 'fulfilled' && trades.status === 'fulfilled'
        ? { orders: orders.value, trades: trades.value }
        : undefined,
    balance: balance.status === 'fulfilled' ? balance.value : null,
    heldSats: held.status === 'fulfilled' ? held.value : undefined,
  }
}
