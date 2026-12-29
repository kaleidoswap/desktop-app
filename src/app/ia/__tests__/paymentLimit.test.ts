import { expect, it } from 'vitest'

import { largestPaymentSats, openingSats } from '../liquidity'

const open = {
  is_usable: true,
  local_balance_sat: 295_956,
  next_outbound_htlc_limit_msat: 30_000_000,
  ready: true,
}
const opening = { ...open, is_usable: false, ready: false }

it('takes the payment limit and the opening balance from the right channels', () => {
  expect(largestPaymentSats([open, open])).toBe(30_000)
  expect(largestPaymentSats([opening])).toBe(0)
  expect(openingSats([open, opening])).toBe(295_956)
})
