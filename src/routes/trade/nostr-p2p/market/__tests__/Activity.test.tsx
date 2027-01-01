import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { Trade } from '../../api'
import { demoOrder, demoTrades } from '../../preview/fixtures'
import { Activity } from '../Activity'

const offer = demoOrder('sell', {
  mine: true,
  order_id: 'offer',
  state: 'matching',
})
const trade = (status: Trade['status']): Trade => ({
  ...demoTrades()[0],
  id: 'offer',
  role: 'maker',
  side: 'sell',
  status,
})
const show = (trades: Trade[]) =>
  render(
    <Activity
      balance={undefined}
      onChanged={() => {}}
      orders={[offer]}
      trades={trades}
    />
  )

describe('activity list', () => {
  it('lists a taken offer once and does not call it sold yet', () => {
    show([trade('negotiating')])
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.queryByText(/Sold/)).toBeNull()
    expect(screen.getByText(/^Sell /)).toBeTruthy()
  })

  it('says sold once the trade has settled', () => {
    show([trade('settled')])
    expect(screen.getByText(/^Sold /)).toBeTruthy()
  })
})
