import { expect, it } from 'vitest'

import {
  bitcoinCoins,
  estimateOnchainFee,
  maxOnchainAmount,
} from '../onchainFee'

it('never counts coins that hold assets', () => {
  expect(
    bitcoinCoins([
      { utxo: { btc_amount: 1_000, colorable: false } },
      { utxo: { btc_amount: 5_000, colorable: true } },
      { utxo: { btc_amount: 3_000, colorable: false } },
    ])
  ).toEqual([3_000, 1_000])
})

it('costs more when more coins are needed', () => {
  const coins = [100_000, 100_000]
  expect(estimateOnchainFee(coins, 150_000, 2)).toBeGreaterThan(
    estimateOnchainFee(coins, 50_000, 2)
  )
})

it('sends everything minus the cost and never goes below zero', () => {
  expect(maxOnchainAmount(100_000, [100_000], 1)).toBe(100_000 - 155)
  expect(maxOnchainAmount(50, [50], 10)).toBe(0)
})
