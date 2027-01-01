import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { NodeApiWrapper } from '../../../api/node-api-wrapper'
import { setWalletOverride } from '../../../api/wallet-override'
import { store } from '../../../app/store'
import { i18n } from '../../../i18n'
import { setNodeReachability } from '../../../slices/node/node.slice'
import { nodeSettingsActions } from '../../../slices/nodeSettings/nodeSettings.slice'
import { Component } from '..'

const balance = (spendable: number) => ({
  data: {
    colored: { future: 0, settled: 0, spendable: 0 },
    vanilla: { future: spendable, settled: spendable, spendable },
  },
})

beforeEach(async () => {
  await i18n.changeLanguage('en')
  vi.spyOn(NodeApiWrapper.prototype, 'getBtcBalance').mockResolvedValue(
    balance(1234) as never
  )
  vi.spyOn(NodeApiWrapper.prototype, 'listChannels').mockResolvedValue({
    data: { channels: [] },
  } as never)
  setWalletOverride({
    getBtcBalance: async () => balance(777_777),
  } as never)
  store.dispatch(
    nodeSettingsActions.setNodeSettings({
      name: 'Test node',
      network: 'SignetCustom',
      node_url: 'http://127.0.0.1:3001',
    })
  )
  store.dispatch(setNodeReachability({ status: 'reachable' }))
})
afterEach(() => {
  setWalletOverride(null)
  vi.restoreAllMocks()
})

const open = (path: string) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<p>Node wallet</p>} path="/wallet-dashboard" />
          <Route element={<Component />} path="*" />
        </Routes>
      </MemoryRouter>
    </Provider>
  )

it('opens the node wallet, which shows both balances, when a node is connected', async () => {
  open('/p2p/home')
  expect(await screen.findByText('Node wallet')).toBeVisible()
})

it('leaves a test node out of the mainnet total', () => {
  open('/mainnet/home')
  expect(screen.queryByText('Node wallet')).toBeNull()
  expect(screen.queryByText(/1,234/)).toBeNull()
  expect(NodeApiWrapper.prototype.getBtcBalance).not.toHaveBeenCalled()
})
