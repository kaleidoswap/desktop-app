import { expect, it } from 'vitest'

import { carrierSats, readPaymentInput } from '../paymentInput'

const yes = () => true
const no = () => false

it('uses the invoice of a unified code only when Lightning can pay it', () => {
  const code = 'bitcoin:TB1QEXAMPLE?amount=0.0005&lightning=LNTB500U1EXAMPLE'
  expect(readPaymentInput(code, yes)).toEqual({ target: 'lntb500u1example' })
  expect(readPaymentInput(code, no)).toEqual({
    sats: 50_000,
    target: 'tb1qexample',
  })
})

it('asks about the amount in the code', () => {
  const asked: unknown[] = []
  readPaymentInput('bitcoin:tb1q?amount=0.001&lightning=lntb1', (sats) => {
    asked.push(sats)
    return true
  })
  expect(asked).toEqual([100_000])
})

it('leaves plain addresses alone, including case-sensitive ones', () => {
  expect(readPaymentInput(' mzExampleAddr ', yes).target).toBe('mzExampleAddr')
  expect(readPaymentInput('lightning:LNTB1ABC', yes).target).toBe('lntb1abc')
  expect(readPaymentInput('rgb:Asset/x?y', yes).target).toBe('rgb:Asset/x?y')
})

it('counts the bitcoin an asset invoice takes, never a plain invoice', () => {
  expect(carrierSats({ amt_msat: 3_000_000, asset_id: 'rgb:x' })).toBe(3_000)
  expect(carrierSats({ amt_msat: 3_000_000 })).toBe(0)
  expect(carrierSats(null)).toBe(0)
})
