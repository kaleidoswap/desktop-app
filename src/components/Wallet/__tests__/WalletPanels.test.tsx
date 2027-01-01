import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'

import { store } from '../../../app/store'
import { i18n } from '../../../i18n'
import {
  demoOrder,
  demoTrades,
} from '../../../routes/trade/nostr-p2p/preview/fixtures'
import { MarketPanel } from '../WalletPanels'

const open = async (
  activity?: Parameters<typeof MarketPanel>[0]['activity']
) => {
  await i18n.changeLanguage('en')
  render(
    <Provider store={store}>
      <MemoryRouter>
        <MarketPanel
          activity={activity}
          heldSats={20_400}
          pendingSats={21_200}
          readySats={412_300}
          to="/market"
        />
      </MemoryRouter>
    </Provider>
  )
}

it('lists open offers and running trades, and leaves out finished ones', async () => {
  const [settled] = demoTrades()
  await open({
    orders: [demoOrder('sell'), demoOrder('buy', { state: 'cancelled' })],
    trades: [
      settled!,
      {
        ...settled!,
        confirmations: 1,
        id: 'live',
        required: 3,
        status: 'broadcast',
      },
    ],
  })
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
  expect(screen.getByText('Confirming 1/3')).toBeVisible()
  expect(screen.getByText('Sell 100 DEMO')).toBeVisible()
  expect(screen.getByText(/412,300 sats/)).toHaveTextContent(
    'Ready to trade: 412,300 sats · 21,200 sats confirming · 20,400 sats more held with assets'
  )
})

it('does not claim an empty market when the wallet is closed', async () => {
  await open()
  expect(screen.queryByText(/No offers or trades/)).toBeNull()
  expect(screen.queryByText(/412,300/)).toBeNull()
})
