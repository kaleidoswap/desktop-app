import { expect, it } from 'vitest'

import { recentMovements } from '../movements'

const kinds = (input: Parameters<typeof recentMovements>[0]) =>
  recentMovements(input, 10).map(({ id, kind, amount, pending }) => ({
    amount,
    id,
    kind,
    pending,
  }))

it('shows money that moved, newest first, with pending transactions on top', () => {
  expect(
    kinds({
      payments: [
        {
          amt_msat: 5_000_000,
          created_at: 20,
          inbound: true,
          payment_hash: 'in',
          status: 'Succeeded',
        },
        {
          amt_msat: 7_000_000,
          created_at: 30,
          inbound: true,
          payment_hash: 'unpaid',
          status: 'Pending',
        },
        {
          amt_msat: 9_000_000,
          created_at: 31,
          inbound: false,
          payment_hash: 'failed',
          status: 'Failed',
        },
      ] as never,
      transactions: [
        {
          confirmation_time: { timestamp: 10 },
          received: 100,
          sent: 1_100,
          transaction_type: 'User',
          txid: 'old',
        },
        { received: 500, sent: 0, transaction_type: 'User', txid: 'new' },
      ],
    })
  ).toEqual([
    { amount: 500, id: 'tx:new', kind: 'received', pending: true },
    { amount: 5_000, id: 'ln:in', kind: 'received', pending: false },
    { amount: 1_000, id: 'tx:old', kind: 'sent', pending: false },
  ])
})

it('counts a swap once, not also as its payment', () => {
  expect(
    kinds({
      payments: [
        {
          amt_msat: 1_000,
          created_at: 1,
          inbound: true,
          payment_hash: 'swap',
          status: 'Succeeded',
        },
      ] as never,
      swaps: {
        taker: [
          {
            completed_at: 1,
            from_asset: 'rgb:usdt',
            payment_hash: 'swap',
            qty_from: 10,
            qty_to: 60_000_000,
            status: 'Succeeded',
            to_asset: null,
          },
        ] as never,
      },
    })
  ).toEqual([
    { amount: 60_000, id: 'swap:swap', kind: 'swapped', pending: false },
  ])
})
