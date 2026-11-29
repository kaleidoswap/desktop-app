import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { lightningBalanceSats } from '../../app/ia/liquidity'
import {
  lightningConnected,
  portfolioSats,
  swapEntryPath,
} from '../../app/ia/routing'
import {
  desktopPathname,
  MAINNET_HOME_PATH,
  MAINNET_WALLET_PATH,
  P2P_BALANCE_PATH,
  TRADE_NOSTR_P2P_PATH,
} from '../../app/router/paths'
import { useAppDispatch, useAppSelector } from '../../app/store/hooks'
import { EnableLightningCard } from '../../components/Lightning/EnableLightningCard'
import { nodeApi } from '../../slices/nodeApi/nodeApi.slice'
import { uiSliceActions } from '../../slices/ui/ui.slice'
import { availableSats, marketApi } from '../trade/nostr-p2p/api'
import { fmtUnits } from '../trade/nostr-p2p/format'
import { useOptionalP2pSession } from '../trade/nostr-p2p/session'
import { HomeView, type HomeModel } from './HomeView'

const OPEN = new Set(['open', 'matching', ''])

export function Component() {
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const mainnet = desktopPathname(useLocation().pathname) === MAINNET_HOME_PATH
  const session = useOptionalP2pSession()
  const account = useAppSelector((state) => state.nodeSettings.data)
  const reachability = useAppSelector((state) => state.node.reachability)
  const nodeConnected = lightningConnected({
    accountName: account.name,
    reachability,
  })
  const btc = nodeApi.useBtcBalanceQuery(undefined, { skip: !nodeConnected })
  const channels = nodeApi.useListChannelsQuery(undefined, {
    skip: !nodeConnected,
  })
  const [tradingSats, setTradingSats] = useState<number | null>(null)
  const [assets, setAssets] = useState<HomeModel['assets']>([])
  const [activeTrades, setActiveTrades] = useState(0)
  const [openOffers, setOpenOffers] = useState(0)
  const [tradingLoaded, setTradingLoaded] = useState(false)
  const running = session?.phase === 'running'

  useEffect(() => {
    if (!running) {
      setTradingLoaded(true)
      return
    }
    let live = true
    void Promise.all([
      marketApi.balance(),
      marketApi.trades(),
      marketApi.orders(),
    ])
      .then(([balance, trades, orders]) => {
        if (!live) return
        setTradingSats(availableSats(balance))
        setAssets(
          (balance.assets ?? []).map((asset) => ({
            amount: fmtUnits(asset.total, asset.precision),
            id: asset.asset_id,
            label: asset.ticker || asset.name,
          }))
        )
        setActiveTrades(
          trades.filter((trade) => trade.status === 'negotiating').length
        )
        setOpenOffers(
          orders.filter((order) => order.mine && OPEN.has(order.state ?? ''))
            .length
        )
      })
      .catch(() => {
        if (live) setTradingSats(null)
      })
      .finally(() => {
        if (live) setTradingLoaded(true)
      })
    return () => {
      live = false
    }
  }, [running, session?.account])

  const onchainSats = running ? tradingSats : null
  const lightningSats = nodeConnected
    ? lightningBalanceSats(channels.data?.channels ?? [])
    : null
  const coloredSats = nodeConnected
    ? (btc.data?.colored?.spendable ?? null)
    : null
  const nodeOnchain = nodeConnected
    ? (btc.data?.vanilla?.spendable ?? null)
    : null
  const onchain =
    onchainSats != null || nodeOnchain != null
      ? (onchainSats ?? 0) + (nodeOnchain ?? 0)
      : null
  const model: HomeModel = {
    activeTrades,
    assets,
    canMove: Boolean(running && nodeConnected),
    coloredSats,
    lightningEmpty:
      nodeConnected && (lightningSats ?? 0) + (nodeOnchain ?? 0) === 0,
    lightningSats,
    loading:
      !tradingLoaded ||
      (nodeConnected && (btc.isLoading || channels.isLoading)),
    nodeConnected,
    onchainSats: onchain,
    openOffers,
    totalSats: portfolioSats({
      colored: coloredSats,
      lightning: lightningSats,
      onchain,
    }),
  }

  return (
    <HomeView
      lightning={nodeConnected ? null : <EnableLightningCard />}
      model={model}
      onMove={() => navigate(`${TRADE_NOSTR_P2P_PATH}?funds=1`)}
      onReceive={() =>
        dispatch(
          uiSliceActions.setModal({ assetId: undefined, type: 'deposit' })
        )
      }
      onSend={() =>
        dispatch(
          uiSliceActions.setModal({ assetId: undefined, type: 'withdraw' })
        )
      }
      onSwap={() => navigate(swapEntryPath(mainnet))}
      walletTo={mainnet ? MAINNET_WALLET_PATH : P2P_BALANCE_PATH}
    />
  )
}
