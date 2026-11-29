import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, expect, it, vi } from 'vitest'

import { i18n } from '../../../i18n'
import { HomeView, type HomeModel } from '../HomeView'

const model: HomeModel = {
  activeTrades: 1,
  assets: [{ amount: '2', id: 'rgb:1', label: 'USDT' }],
  canMove: true,
  coloredSats: 500,
  lightningEmpty: true,
  lightningSats: 0,
  loading: false,
  nodeConnected: true,
  onchainSats: 20_000,
  openOffers: 0,
  totalSats: 20_500,
}

beforeAll(async () => {
  await i18n.changeLanguage('en')
})

it('shows cross-profile bitcoin and offers to move funds into Lightning', async () => {
  const onMove = vi.fn()
  const onSwap = vi.fn()
  render(
    <MemoryRouter>
      <HomeView
        model={model}
        onMove={onMove}
        onReceive={vi.fn()}
        onSend={vi.fn()}
        onSwap={onSwap}
        walletTo="/p2p/wallet"
      />
    </MemoryRouter>
  )
  expect(screen.getByText('20,500 sats')).toBeVisible()
  expect(screen.getByText('USDT')).toBeVisible()
  expect(screen.getByText('1')).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Move funds' }))
  expect(onMove).toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Swap' }))
  expect(onSwap).toHaveBeenCalled()
  expect(screen.getByRole('link', { name: 'Wallet details' })).toHaveAttribute(
    'href',
    '/p2p/wallet'
  )
})

it('shows Enable Lightning only when the caller passes the card', () => {
  render(
    <MemoryRouter>
      <HomeView
        lightning={<p>Enable Lightning card</p>}
        model={{ ...model, lightningEmpty: false, nodeConnected: false }}
        onMove={vi.fn()}
        onReceive={vi.fn()}
        onSend={vi.fn()}
        onSwap={vi.fn()}
        walletTo="/mainnet/wallet"
      />
    </MemoryRouter>
  )
  expect(screen.getByText('Enable Lightning card')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Move funds' })).toBeNull()
})
