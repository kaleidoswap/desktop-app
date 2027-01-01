import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { store } from '../../../../../app/store'
import { i18n } from '../../../../../i18n'
import { nodeApi } from '../../../../../slices/nodeApi/nodeApi.slice'
import { nodeSettingsActions } from '../../../../../slices/nodeSettings/nodeSettings.slice'
import { WithdrawModalContent } from '..'

const wrapper = vi.hoisted(() => vi.fn())
vi.mock('../../../../../api/client', () => ({
  getConnectedNodeApiWrapper: wrapper,
  getNodeApiWrapper: wrapper,
  getNodeHealthApiWrapper: wrapper,
}))
vi.mock('../../../../../hooks/useBitcoinPrice', () => ({
  useBitcoinPrice: () => ({ formatFiat: () => null }),
}))

const sendRgb = vi.fn()
const sendPayment = vi.fn()
const decodeInvoice = vi.fn()
const asset = {
  asset_id: 'rgb:test',
  balance: { future: 90_000, settled: 90_000, spendable: 90_000 },
  name: 'Test',
  precision: 2,
  ticker: 'TEST',
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  sendRgb.mockReset().mockResolvedValue({ data: { txid: 'tx' } })
  sendPayment
    .mockReset()
    .mockResolvedValue({ data: { payment_hash: 'h', status: 'Succeeded' } })
  wrapper.mockReturnValue({
    decodeLNInvoice: decodeInvoice,
    decodeRgbInvoice: async () => ({
      data: {
        asset_id: null,
        assignment: { type: 'Fungible', value: 12_345 },
        recipient_id: 'recipient',
        recipient_type: 'Blind',
        transport_endpoints: ['rpc://proxy.example'],
      },
    }),
    estimateFee: async () => ({ data: { fee_rate: 2 } }),
    getAssetBalance: async () => ({
      data: { ...asset.balance, offchain_outbound: 50_000 },
    }),
    getBtcBalance: async () => ({
      data: {
        colored: { future: 0, settled: 0, spendable: 0 },
        vanilla: { future: 0, settled: 0, spendable: 0 },
      },
    }),
    getNetworkInfo: async () => ({ data: { network: 'Signet' } }),
    listAssets: async () => ({ data: { nia: [asset] } }),
    listChannels: async () => ({
      data: {
        channels: [
          {
            asset_id: 'rgb:test',
            asset_local_amount: 50_000,
            channel_id: 'one',
            is_usable: true,
            local_balance_sat: 100_000,
            next_outbound_htlc_limit_msat: 90_000_000,
            outbound_balance_msat: 100_000_000,
            ready: true,
          },
        ],
      },
    }),
    listPayments: async () => ({ data: { payments: [] } }),
    listTransactions: async () => ({ data: { transactions: [] } }),
    listUnspents: async () => ({ data: { unspents: [] } }),
    sendPayment,
    sendRgb,
  })
  store.dispatch(nodeApi.util.resetApiState())
  store.dispatch(
    nodeSettingsActions.setNodeSettings({
      name: 'Example',
      network: 'Signet',
      proxy_endpoint: 'rpc://proxy.example',
    })
  )
})

const paste = async (value: string) => {
  render(
    <Provider store={store}>
      <MemoryRouter>
        <WithdrawModalContent onClose={() => {}} />
      </MemoryRouter>
    </Provider>
  )
  await waitFor(() =>
    expect(
      nodeApi.endpoints.listAssets.select()(store.getState()).data
    ).toBeDefined()
  )
  await new Promise((resolve) => setTimeout(resolve, 100))
  fireEvent.change(screen.getByRole('textbox'), { target: { value } })
}

it('shows and sends the amount an RGB invoice asks for even when it names no asset', async () => {
  await paste('rgb:open-invoice')
  expect(await screen.findByText('123.45 TEST')).toBeVisible()
  // Nothing to type: only the address is editable.
  expect(screen.getAllByRole('textbox')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  fireEvent.click(
    await screen.findByRole('button', { name: 'Send 123.45 TEST' })
  )
  await waitFor(() => expect(sendRgb).toHaveBeenCalledTimes(1))
  const [recipient] = sendRgb.mock.calls[0][0].recipient_map['rgb:test']
  expect(recipient.assignment).toEqual({ type: 'Fungible', value: 12_345 })
})

it('pays a Lightning invoice from the channel when nothing is on-chain', async () => {
  decodeInvoice.mockResolvedValue({
    data: { amt_msat: 25_000_000, payment_hash: 'h' },
  })
  await paste('lntbs250u1example')
  expect(await screen.findByText('25,000 sats')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  fireEvent.click(
    await screen.findByRole('button', { name: 'Pay 25,000 sats' })
  )
  await waitFor(() => expect(sendPayment).toHaveBeenCalledTimes(1))
})

it('names the bitcoin an asset invoice takes in the button that pays it', async () => {
  decodeInvoice.mockResolvedValue({
    data: {
      amt_msat: 80_000_000,
      asset_amount: 100,
      asset_id: 'rgb:test',
      payment_hash: 'h',
    },
  })
  await paste('lntbs800u1example')
  expect(await screen.findByText('Bitcoin sent along')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(
    await screen.findByRole('button', { name: 'Pay 1.00 TEST + 80,000 sats' })
  ).toBeVisible()
})
