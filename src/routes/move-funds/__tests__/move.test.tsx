import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import axios from 'axios'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { store } from '../../../app/store'
import { i18n } from '../../../i18n'
import { nodeApi } from '../../../slices/nodeApi/nodeApi.slice'
import { nodeSettingsActions } from '../../../slices/nodeSettings/nodeSettings.slice'
import { Component } from '..'

const wrapper = vi.hoisted(() => vi.fn())
vi.mock('../../../api/client', () => ({
  getConnectedNodeApiWrapper: wrapper,
  getNodeApiWrapper: wrapper,
  getNodeHealthApiWrapper: wrapper,
}))

const LSP = `03${'b'.repeat(64)}@lsp.example:9735`
const openChannel = vi.fn()
const connectPeer = vi.fn(async () => ({ data: {} }))
const channel = {
  channel_id: 'one',
  is_usable: true,
  local_balance_sat: 420_000,
  outbound_balance_msat: 410_000_000,
  peer_alias: 'Example peer',
  peer_pubkey: '02aa',
  ready: true,
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  openChannel.mockReset().mockResolvedValue({ data: {} })
  connectPeer.mockClear()
  vi.spyOn(axios, 'get').mockResolvedValue({
    data: { lsp_connection_url: LSP },
  })
  wrapper.mockReturnValue({
    connectPeer,
    getBtcBalance: async () => ({
      data: {
        colored: { future: 0, settled: 0, spendable: 0 },
        vanilla: { future: 900_000, settled: 900_000, spendable: 900_000 },
      },
    }),
    getNetworkInfo: async () => ({ data: { network: 'Signet' } }),
    listAssets: async () => ({ data: {} }),
    listChannels: async () => ({ data: { channels: [channel] } }),
    listPeers: async () => ({ data: { peers: [] } }),
    listUnspents: async () => ({
      data: { unspents: [{ utxo: { btc_amount: 900_000, colorable: false } }] },
    }),
    openChannel,
  })
  store.dispatch(nodeApi.util.resetApiState())
  store.dispatch(
    nodeSettingsActions.setNodeSettings({
      default_lsp_url: 'https://lsp.example/',
      name: 'Example',
      network: 'Signet',
    })
  )
})

const open = () =>
  render(
    <Provider store={store}>
      <MemoryRouter>
        <Component />
      </MemoryRouter>
    </Provider>
  )

const enter = async (amount: string) => {
  await screen.findByText('900,000 sats available')
  fireEvent.change(screen.getByRole('textbox'), { target: { value: amount } })
}

it('opens one channel with the provider for the chosen amount', async () => {
  open()
  await enter('200000')
  const move = screen.getByRole('button', { name: 'Move to Lightning' })
  await waitFor(() => expect(move).toBeEnabled())
  expect(screen.getByText('lsp.example')).toBeVisible()
  fireEvent.click(move)
  fireEvent.click(move)
  expect(await screen.findByText('Your bitcoin is on its way')).toBeVisible()
  expect(connectPeer).toHaveBeenCalledWith({
    peer_pubkey_and_addr: LSP,
  })
  expect(openChannel).toHaveBeenCalledTimes(1)
  expect(openChannel.mock.calls[0][0]).toMatchObject({
    capacity_sat: 200_000,
    peer_pubkey_and_opt_addr: LSP,
  })
})

it('does not move less than a channel needs or more than there is', async () => {
  open()
  await enter('1000')
  const move = screen.getByRole('button', { name: 'Move to Lightning' })
  expect(move).toBeDisabled()
  expect(screen.getByText(/at least 50,000 sats/)).toBeVisible()
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: '900000' },
  })
  expect(move).toBeDisabled()
  expect(screen.getByText(/isn't enough on-chain bitcoin/)).toBeVisible()
})

it('says when the provider does not answer and opens nothing', async () => {
  vi.mocked(axios.get).mockRejectedValue(new Error('offline'))
  open()
  await enter('200000')
  const move = screen.getByRole('button', { name: 'Move to Lightning' })
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'provider is not answering'
  )
  expect(move).toBeDisabled()
  expect(openChannel).not.toHaveBeenCalled()
})

it('goes back on-chain only by closing a channel, and asks first', async () => {
  open()
  await screen.findByText('900,000 sats available')
  fireEvent.click(screen.getByRole('button', { name: 'Reverse the direction' }))
  expect(screen.getByText(/you close a channel/)).toBeVisible()
  expect(
    await screen.findByRole('radio', { name: /Example peer/ })
  ).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Move on-chain' }))
  expect(
    await screen.findByRole('heading', {
      name: i18n.t('closeChannelModal.title'),
    })
  ).toBeVisible()
})
