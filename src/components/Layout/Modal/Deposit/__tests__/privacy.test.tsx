import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { afterEach, expect, it, vi } from 'vitest'

import { setWalletOverride } from '../../../../../api/wallet-override'
import { store } from '../../../../../app/store'
import { ERROR_NOT_ENOUGH_UNCOLORED } from '../../../../../constants'
import { i18n } from '../../../../../i18n'
import { createP2pWalletWrapper } from '../../../../../routes/trade/nostr-p2p/walletClient'
import {
  setTransport,
  tauriTransport,
} from '../../../../../routes/trade/nostr-p2p/transport'
import { nodeApi } from '../../../../../slices/nodeApi/nodeApi.slice'
import { Step2 } from '../Step2'

vi.mock('qrcode.react', () => ({ QRCodeCanvas: () => null }))

afterEach(() => {
  cleanup()
  setWalletOverride(null)
  setTransport(tauriTransport)
  store.dispatch(nodeApi.util.resetApiState())
})

it('says so when it falls back to a less private code, and only then', async () => {
  await i18n.changeLanguage('en')
  setTransport({
    async request<T>(_method: string, path: string) {
      return (
        path === '/api/info' ? { network: 'signet' } : { transfers: [] }
      ) as T
    },
  })
  const createRgbInvoice = vi.fn(async ({ witness }: { witness?: boolean }) =>
    witness
      ? { data: { invoice: 'rgb:code', recipient_id: 'r' } }
      : {
          error: {
            data: { error: ERROR_NOT_ENOUGH_UNCOLORED },
            status: 403,
          },
        }
  )
  setWalletOverride(
    Object.assign(createP2pWalletWrapper(), { createRgbInvoice }) as never
  )
  render(
    <Provider store={store}>
      <Step2 assetId="rgb:usdt" onClose={vi.fn()} onPickAsset={vi.fn()} />
    </Provider>
  )
  const notice = i18n.t('receiveView.lessPrivate')
  expect(
    await screen.findByText(notice, { exact: false }, { timeout: 4000 })
  ).toBeVisible()
  expect(createRgbInvoice.mock.calls.map(([body]) => body.witness)).toEqual([
    false,
    true,
  ])
  fireEvent.click(
    screen.getByRole('button', { name: i18n.t('receiveView.usePrivate') })
  )
  expect(await screen.findByRole('dialog')).toBeVisible()
  expect(screen.queryByText(notice, { exact: false })).toBeNull()
})
