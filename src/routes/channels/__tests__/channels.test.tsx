import { render, screen, within } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { store } from '../../../app/store'
import { i18n } from '../../../i18n'
import { nodeApi } from '../../../slices/nodeApi/nodeApi.slice'
import { Component } from '..'

const wrapper = vi.hoisted(() => vi.fn())
vi.mock('../../../api/client', () => ({
  getConnectedNodeApiWrapper: wrapper,
  getNodeApiWrapper: wrapper,
  getNodeHealthApiWrapper: wrapper,
}))

const listChannels = vi.fn()

beforeEach(async () => {
  await i18n.changeLanguage('en')
  wrapper.mockReturnValue({
    getNodeInfo: async () => ({ data: { pubkey: '02ff' } }),
    listAssets: async () => ({
      data: {
        nia: [
          {
            asset_id: 'rgb:usdt',
            name: 'Tether',
            precision: 2,
            ticker: 'USDT',
          },
        ],
      },
    }),
    listChannels,
    listPeers: async () => ({ data: { peers: [{ pubkey: '02aa' }] } }),
  })
  store.dispatch(nodeApi.util.resetApiState())
})

const open = () =>
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Component />
      </MemoryRouter>
    </Provider>
  )

it('says what can be sent and received, counting only usable channels', async () => {
  listChannels.mockResolvedValue({
    data: {
      channels: [
        {
          channel_id: 'btc',
          inbound_balance_msat: 580_000_000,
          is_usable: true,
          local_balance_sat: 420_000,
          outbound_balance_msat: 410_000_000,
          peer_alias: 'Example peer',
          ready: true,
        },
        {
          channel_id: 'new',
          inbound_balance_msat: 0,
          is_usable: false,
          local_balance_sat: 70_000,
          outbound_balance_msat: 70_000_000,
          peer_pubkey: '02aaaaaaaaaaaa',
          ready: false,
        },
        {
          asset_id: 'rgb:usdt',
          asset_local_amount: 18_000,
          asset_remote_amount: 32_000,
          channel_id: 'usdt',
          is_usable: false,
          peer_alias: 'Other peer',
          ready: true,
        },
      ],
    },
  })
  open()
  const summary = within(screen.getByRole('region', { name: 'Lightning' }))
  expect(await summary.findByText('410,000')).toBeVisible()
  expect(summary.getByText('580,000')).toBeVisible()
  const [btc, opening, usdt] = screen.getAllByRole('listitem')
  expect(btc).toHaveTextContent('Example peer · active')
  expect(opening).toHaveTextContent('opening')
  expect(await within(usdt).findByText('You can send 180 USDT')).toBeVisible()
  expect(usdt).toHaveTextContent('peer offline')
  expect(usdt).toHaveTextContent('You can receive 320 USDT')
})

it('does not present an unreadable node as an empty one', async () => {
  listChannels.mockRejectedValue(new Error('offline'))
  open()
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.queryByText(/No channels yet/)).toBeNull()
})
