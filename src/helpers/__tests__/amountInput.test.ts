import { describe, expect, it } from 'vitest'

import { formatAmountInput, parseAmountInput } from '../amountInput'

describe('amount input', () => {
  it('reads decimals the way the language writes them', () => {
    expect(parseAmountInput('120,50', '120.5', 6, 'it-IT')).toBe('120.50')
    expect(parseAmountInput('120.50', '120.5', 6, 'en-US')).toBe('120.50')
  })

  it('never turns a thousands separator into decimals', () => {
    expect(parseAmountInput('1.2345', '1234', 6, 'it-IT')).toBe('12345')
    expect(parseAmountInput('1,2345', '1234', 6, 'en-US')).toBe('12345')
  })

  it.each(['.', ','])('takes a typed "%s" as the decimal separator', (key) => {
    expect(parseAmountInput(`0${key}`, '0', 8, 'it-IT')).toBe('0.')
    expect(parseAmountInput(`0${key}`, '0', 8, 'en-US')).toBe('0.')
  })

  it('has no decimals for whole units and ignores letters', () => {
    expect(parseAmountInput('12.', '12', 0, 'en-US')).toBe('12')
    expect(parseAmountInput('12a', '12', 0, 'en-US')).toBe('12')
  })

  it('round-trips what it shows', () => {
    for (const locale of ['it-IT', 'en-US', 'fr-FR', 'de-DE'])
      expect(
        parseAmountInput(formatAmountInput('1234567.89', locale), '', 2, locale)
      ).toBe('1234567.89')
  })
})
