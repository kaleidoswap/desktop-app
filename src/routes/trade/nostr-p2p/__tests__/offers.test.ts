import { expect, it } from 'vitest'

import { bookPosition, committedByOffers } from '../book'
import { DEMO, demoOrder } from '../preview/fixtures'

it('counts only open offers as already promised', () => {
  const own = [
    demoOrder('sell', { amount: 30 }),
    demoOrder('sell', { amount: 20 }),
    demoOrder('sell', { amount: 7, asset_id: 'rgb:other' }),
    demoOrder('sell', { amount: 5, state: 'matching' }),
    demoOrder('buy'),
    demoOrder('buy', { state: 'expired' }),
  ]
  expect(committedByOffers(own, own[0]!.asset_id)).toEqual({
    asset: 50,
    sats: DEMO.price + DEMO.rgb,
  })
})

it('places a new order after equal prices on its own side', () => {
  const book = [
    demoOrder('sell', { unit_price: 100 }),
    demoOrder('sell', { unit_price: 110 }),
    demoOrder('buy', { unit_price: 90 }),
  ]
  expect(bookPosition(book, 'sell', 99)).toEqual({ position: 1, total: 3 })
  expect(bookPosition(book, 'sell', 100)).toEqual({ position: 2, total: 3 })
  expect(bookPosition(book, 'buy', 95)).toEqual({ position: 1, total: 2 })
})
