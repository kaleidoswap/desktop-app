import { describe, expect, it } from 'vitest'

import { fundsBlock } from '../funds'
import { ESTIMATED_RGB_OUTPUT_SAT, quotedRgbOutput } from '../costs'

describe('fundsBlock', () => {
  it('requires the full reserve and treats an unknown reserve as blocked', () => {
    expect(fundsBlock(14_000, 14_000)).toBe('ok')
    expect(fundsBlock(14_000, 13_999)).toBe('short')
    expect(fundsBlock(14_000, 0)).toBe('short')
    expect(fundsBlock(0, 0)).toBe('ok')
    expect(fundsBlock(null, 50_000)).toBe('unknown')
    expect(fundsBlock(1_000, null)).toBe('unknown')
  })
})

describe('quotedRgbOutput', () => {
  it('uses a reported figure, then a unanimous book, then the build estimate', () => {
    expect(quotedRgbOutput(2_000, [{ rgb_output_sat: 1_000 }])).toBe(2_000)
    expect(
      quotedRgbOutput(undefined, [
        { rgb_output_sat: 1_000 },
        { rgb_output_sat: 1_000 },
      ])
    ).toBe(1_000)
    expect(
      quotedRgbOutput(undefined, [
        { rgb_output_sat: 1_000 },
        { rgb_output_sat: 2_000 },
      ])
    ).toBe(ESTIMATED_RGB_OUTPUT_SAT)
    expect(quotedRgbOutput(null, [])).toBe(ESTIMATED_RGB_OUTPUT_SAT)
  })
})
