import { Button } from 'kaleido-ui'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'

import { marketEntryPath, swapEntryPath } from '../../app/ia/routing'
import {
  desktopPathname,
  MAINNET_ACTIVITY_PATH,
  MAINNET_HOME_PATH,
  MAINNET_WALLET_PATH,
  P2P_ACTIVITY_PATH,
  P2P_BALANCE_PATH,
  WALLET_DASHBOARD_PATH,
  WALLET_SETUP_PATH,
} from '../../app/router/paths'
import { useAppDispatch, useAppSelector } from '../../app/store/hooks'
import { useMovements } from '../../components/Wallet/useMovements'
import { MarketPanel } from '../../components/Wallet/WalletPanels'
import { WalletView } from '../../components/Wallet/WalletView'
import { BTC_ASSET_ID } from '../../constants'
import { uiSliceActions, uiSliceSeletors } from '../../slices/ui/ui.slice'
import { rgbIconTicker } from '../../utils/rgbUtils'
import { useNodeConnected } from '../p2p-home/networks'
import { bitcoinSummary } from '../p2p-home/summary'
import {
  readTradingWallet,
  type TradingWalletRead,
} from '../trade/nostr-p2p/readWallet'
import { useOptionalP2pSession } from '../trade/nostr-p2p/session'

/** The wallet without a node. With one, the node's page shows both together. */
export function Component() {
  const mainnet = desktopPathname(useLocation().pathname) === MAINNET_HOME_PATH
  const nodeConnected = useNodeConnected(mainnet)
  const modal = useAppSelector(uiSliceSeletors.modal)
  // A node can come online while a payment is being written. Leave it alone.
  if (nodeConnected && modal.type === 'none')
    return <Navigate replace to={WALLET_DASHBOARD_PATH} />
  return <OnchainOnly mainnet={mainnet} />
}

function OnchainOnly({ mainnet }: { mainnet: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const session = useOptionalP2pSession()
  const running = session?.phase === 'running'
  const opening =
    session?.phase === 'starting' ||
    (session?.phase === 'loading' && session.options?.length !== 0)
  const [read, setRead] = useState<
    (TradingWalletRead & { account: string }) | null
  >(null)
  const account = session?.account ?? ''
  const walletTo = mainnet ? MAINNET_WALLET_PATH : P2P_BALANCE_PATH

  useEffect(() => {
    if (!running) return
    let live = true
    const load = () =>
      readTradingWallet().then((result) => {
        if (live) setRead({ account, ...result })
      })
    void load()
    const id = setInterval(() => void load(), 15_000)
    return () => {
      live = false
      clearInterval(id)
    }
  }, [running, account])

  const current = running && read?.account === account ? read : null
  const balance = current?.balance ?? undefined
  const btc = bitcoinSummary(balance)
  const { movements } = useMovements(
    balance?.assets?.map((asset) => asset.asset_id),
    running
  )
  // Without an open wallet the dialogs have nothing to read, so open the wallet first.
  const open = (type: 'deposit' | 'withdraw', newAsset = false) =>
    running
      ? dispatch(
          uiSliceActions.setModal(
            type === 'deposit'
              ? { assetId: newAsset ? undefined : BTC_ASSET_ID, newAsset, type }
              : { assetId: BTC_ASSET_ID, type }
          )
        )
      : navigate(walletTo)
  const loading = opening || (running && !current)

  return (
    <WalletView
      activityTo={mainnet ? MAINNET_ACTIVITY_PATH : P2P_ACTIVITY_PATH}
      enableLightningTo={`${WALLET_SETUP_PATH}?node=choose`}
      model={{
        assets: (balance?.assets ?? []).map((asset) => ({
          iconTicker: rgbIconTicker(
            asset.asset_id,
            asset.ticker,
            session?.config?.key
          ),
          id: asset.asset_id,
          name: asset.name,
          onchain: asset.total,
          precision: asset.precision,
          ticker: asset.ticker || asset.name,
        })),
        assetsState: loading
          ? 'loading'
          : running && !balance
            ? 'unavailable'
            : 'ready',
        hasLightning: false,
        heldWithAssets: 0,
        incomingSats: btc.pending,
        lightningSats: null,
        loading,
        movements: running ? movements : loading ? null : [],
        onchainSats: balance ? btc.ready : null,
        separate: { sats: 0, state: 'none' },
      }}
      notice={
        !running && !opening ? (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-surface-card p-5 sm:p-6">
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="font-bold text-content-primary">
                {t('walletView.closedTitle')}
              </h2>
              <p className="mt-1 text-sm text-content-secondary">
                {t('walletView.closedBody')}
              </p>
            </div>
            <Button asChild>
              <Link to={walletTo}>{t('walletView.openOnchain')}</Link>
            </Button>
          </section>
        ) : undefined
      }
      onAddAsset={() => open('deposit', true)}
      onReceive={() => open('deposit')}
      onSend={() => open('withdraw')}
      onSwap={() => navigate(swapEntryPath(mainnet))}
      panels={
        running && (
          <MarketPanel
            activity={current?.activity}
            heldSats={current?.heldSats}
            pendingSats={btc.pending}
            readySats={balance && btc.ready}
            to={marketEntryPath(mainnet)}
          />
        )
      }
      separateWallet={running ? { to: walletTo } : undefined}
    />
  )
}
