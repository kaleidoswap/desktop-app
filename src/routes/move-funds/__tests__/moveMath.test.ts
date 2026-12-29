import { expect, it } from 'vitest'

import { maxMove, moveFee, moveProblem, usableAfterMove } from '../moveMath'

const coins = [800_000, 400_000]

it('keeps room for the cost when everything is moved', () => {
  const max = maxMove(1_200_000, coins)
  expect(max + moveFee(coins, max)).toBeLessThanOrEqual(1_200_000)
  expect(moveProblem(max, 1_200_000, coins)).toBeNull()
  expect(moveProblem(max + 2_000, 1_200_000, coins)).toBe('funds')
})

it('refuses amounts a channel cannot have', () => {
  expect(moveProblem(49_999, 1_200_000, coins)).toBe('low')
  expect(moveProblem(16_777_216, 50_000_000, [50_000_000])).toBe('high')
  expect(maxMove(50_000_000, [50_000_000])).toBe(16_777_215)
  expect(maxMove(100, [100])).toBe(0)
})

it('leaves the channel reserve and closing fee out of what becomes usable', () => {
  expect(usableAfterMove(500_000)).toBe(494_000)
})
