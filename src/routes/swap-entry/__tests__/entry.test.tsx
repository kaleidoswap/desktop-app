import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'

import { marketEntryPath, swapEntryPath } from '../../../app/ia/routing'
import {
  P2P_SWAP_PATH,
  P2P_TRADE_PATH,
  TRADE_MARKET_MAKER_PATH,
} from '../../../app/router/paths'
import { Component } from '../index'

const session = vi.hoisted(() => ({ phase: 'running' }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('../../p2p-home/networks', () => ({ useNodeConnected: () => true }))
vi.mock('../../trade/nostr-p2p/session', () => ({
  useOptionalP2pSession: () => session,
}))
vi.mock('../../trade/nostr-p2p/api', () => ({
  marketApi: { book: async () => [] },
}))

it.each([
  ['the market on the book', marketEntryPath(false), 'running', 'Book'],
  ['a quick swap on Lightning', swapEntryPath(false), 'running', 'Lightning'],
  [
    'Lightning while the trading wallet is closed',
    marketEntryPath(false),
    'none',
    'Lightning',
  ],
])('opens %s when nobody is offering', async (_, path, phase, shown) => {
  session.phase = phase
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Component />} path={P2P_SWAP_PATH} />
        <Route element={<p>Book</p>} path={P2P_TRADE_PATH} />
        <Route element={<p>Lightning</p>} path={TRADE_MARKET_MAKER_PATH} />
      </Routes>
    </MemoryRouter>
  )
  expect(await screen.findByText(shown)).toBeVisible()
})
