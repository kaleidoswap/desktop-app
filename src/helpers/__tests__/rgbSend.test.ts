import type { DecodeRGBInvoiceResponse } from '@kaleidoswap/rln-sdk'
import { describe, expect, it } from 'vitest'

import { recipientFromInvoice, transferExpiration } from '../rgbSend'

describe('transferExpiration', () => {
  it('ends ten minutes before an invoice that expires within the day', () => {
    expect(transferExpiration(4600, 1000)).toBe(4000)
  })

  it('lasts a day otherwise', () => {
    expect(transferExpiration(null, 1000)).toBe(87_400)
    expect(transferExpiration(1_000_000, 1000)).toBe(87_400)
  })
})

it('keeps the key, encryption and expiry of the invoice', () => {
  const invoice = {
    encryption: 'Required',
    expiration_timestamp: 4600,
    public_key: 'aa',
    recipient_id: 'tb:utxob:abc',
    transport_endpoints: ['rpcs://proxy.example.com/json-rpc'],
  } as unknown as DecodeRGBInvoiceResponse
  expect(recipientFromInvoice(invoice, 7)).toEqual({
    ...invoice,
    assignment: { type: 'Fungible', value: 7 },
  })
})
