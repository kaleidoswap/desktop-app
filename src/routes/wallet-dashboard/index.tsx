import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import {
  largestPaymentSats,
  lightningBalanceSats,
  openingSats,
} from '../../app/ia/liquidity'
import { marketEntryPath, swapEntryPath } from '../../app/ia/routing'
import {
  CHANNELS_PATH,
  MAINNET_WALLET_PATH,
  MOVE_FUNDS_PATH,
  P2P_BALANCE_PATH,
  WALLET_HISTORY_DEPOSITS_PATH,
  WALLET_SETUP_PATH,
} from '../../app/router/paths'
import { useAppDispatch, useAppSelector } from '../../app/store/hooks'
import { AssetDetailsModal } from '../../components/AssetDetailsModal'
import { useMovements } from '../../components/Wallet/useMovements'
import { MarketPanel, NodePanel } from '../../components/Wallet/WalletPanels'
import {
  WalletView,
  type WalletViewAsset,
} from '../../components/Wallet/WalletView'
import { BTC_ASSET_ID } from '../../constants'
import {
  closingAccount,
  closingAssetUnits,
  closingSats,
} from '../../helpers/closingChannels'
import { nodeApi } from '../../slices/nodeApi/nodeApi.slice'
import { uiSliceActions, uiSliceSeletors } from '../../slices/ui/ui.slice'
import { logger } from '../../utils/logger'
import {
  getAllRgbAssets,
  rgbIconTicker,
  type WalletRgbAsset,
} from '../../utils/rgbUtils'
import {
  nodeWalletNetworkKey,
  useDesktopTestNetworks,
} from '../p2p-home/networks'
import { useTradingBalance } from '../trade/nostr-p2p/useTradingBalance'
import { saveNetwork } from '../trade/nostr-p2p/wallets'

interface NodeAssetBalance {
  incoming: number
  lightning: number | null
  onchain: number | null
}

export const Component = () => {
  const account = useAppSelector((state) => state.nodeSettings.data)
  return (
    <NodeWallet
      key={JSON.stringify([account.network, account.name, account.node_url])}
      network={account.network}
    />
  )
}

function NodeWallet({ network }: { network: string }) {
  const { t } = useTranslation()
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const mainnet = network === 'Mainnet'
  const [listAssets, assetsResponse] =
    nodeApi.endpoints.listAssets.useLazyQuery()
  const [btcBalance, btcResponse] = nodeApi.endpoints.btcBalance.useLazyQuery()
  const [listChannels, channelsResponse] =
    nodeApi.endpoints.listChannels.useLazyQuery()
  const [assetBalance] = nodeApi.endpoints.assetBalance.useLazyQuery()
  const [refreshTransfers] = nodeApi.endpoints.refresh.useMutation()
  const [balances, setBalances] = useState<Record<string, NodeAssetBalance>>({})
  const [details, setDetails] = useState<WalletRgbAsset | null>(null)
  const refreshRequest = useRef<symbol | null>(null)

  const refreshData = useCallback(async () => {
    const request = Symbol()
    refreshRequest.current = request
    // Refresh registers incoming RGB transfers before the asset list is read.
    try {
      await refreshTransfers({}).unwrap()
    } catch (err) {
      logger.error('refreshTransfers failed during wallet refresh:', err)
    }
    if (request === refreshRequest.current)
      await Promise.all([listAssets(), listChannels(), btcBalance()])
  }, [btcBalance, listAssets, listChannels, refreshTransfers])

  useEffect(() => {
    void refreshData()
    const id = setInterval(() => void refreshData(), 30_000)
    return () => {
      refreshRequest.current = null
      clearInterval(id)
    }
  }, [refreshData])

  const nodeAssets = useMemo(
    () => getAllRgbAssets(assetsResponse.data),
    [assetsResponse.data]
  )
  useEffect(() => {
    let current = true
    if (nodeAssets.length)
      void Promise.all(
        nodeAssets.map(async (asset) => {
          const { data, isError } = await assetBalance({
            asset_id: asset.asset_id,
          })
          const known = data && !isError ? data : undefined
          return [
            asset.asset_id,
            {
              incoming: Math.max(
                0,
                (known?.future ?? 0) - (known?.spendable ?? 0)
              ),
              lightning: known?.offchain_outbound ?? null,
              onchain: known?.spendable ?? null,
            },
          ] as const
        })
      ).then((entries) => {
        if (current) setBalances(Object.fromEntries(entries))
      })
    return () => {
      current = false
    }
  }, [
    nodeAssets,
    assetsResponse.fulfilledTimeStamp,
    btcResponse.fulfilledTimeStamp,
    channelsResponse.fulfilledTimeStamp,
    assetBalance,
  ])

  const {
    movements,
    refresh: refreshMovements,
    transfers,
  } = useMovements(
    assetsResponse.data && nodeAssets.map((asset) => asset.asset_id)
  )
  // Sending or receiving happens in a modal over this page.
  const modalOpen = useAppSelector(
    (state) => uiSliceSeletors.modal(state).type !== 'none'
  )
  const wasOpen = useRef(modalOpen)
  useEffect(() => {
    if (wasOpen.current && !modalOpen) {
      void refreshData()
      void refreshMovements()
    }
    wasOpen.current = modalOpen
  }, [modalOpen, refreshData, refreshMovements])
  const account = useAppSelector((state) => state.nodeSettings.data)
  const { data: history } = nodeApi.endpoints.listTransactions.useQueryState()
  const channels = channelsResponse.data?.channels ?? []
  const networkKey = nodeWalletNetworkKey(network)
  const testWallet = useDesktopTestNetworks(mainnet ? [] : undefined).find(
    (option) => option.key === networkKey
  )
  const trading = useTradingBalance(testWallet ? networkKey : '')

  const vanilla = btcResponse.data?.vanilla
  const colored = btcResponse.data?.colored
  const nodeOnchain =
    vanilla?.spendable == null || colored?.spendable == null
      ? null
      : vanilla.spendable + colored.spendable
  // These are lazy queries: before the first request they report neither loading nor data.
  const loading =
    (!btcResponse.data && !btcResponse.isError) ||
    (!channelsResponse.data && !channelsResponse.isError)

  const assets: WalletViewAsset[] = nodeAssets.map((asset) => {
    const balance = balances[asset.asset_id]
    const separate = trading.assets.find((a) => a.asset_id === asset.asset_id)
    return {
      iconTicker: rgbIconTicker(asset.asset_id, asset.ticker, network),
      id: asset.asset_id,
      lightning: balance?.lightning,
      name: asset.name,
      onDetails: () => setDetails(asset),
      onchain:
        balance?.onchain == null
          ? balance?.onchain
          : balance.onchain + (separate?.total ?? 0),
      pending:
        (balance?.incoming ?? 0) +
        closingAssetUnits(
          closingAccount(account),
          asset.asset_id,
          transfers[asset.asset_id],
          undefined,
          channels
        ),
      precision: asset.precision ?? 0,
      ticker: asset.ticker,
    }
  })
  if (assetsResponse.data)
    for (const asset of trading.assets)
      if (!assets.some((known) => known.id === asset.asset_id))
        assets.push({
          iconTicker: rgbIconTicker(asset.asset_id, asset.ticker, network),
          id: asset.asset_id,
          lightning: 0,
          name: asset.name,
          onchain: asset.total,
          precision: asset.precision,
          ticker: asset.ticker || asset.name,
        })

  return (
    <>
      <h1 className="sr-only">{t('p2pShell.wallet')}</h1>
      <WalletView
        activityTo={WALLET_HISTORY_DEPOSITS_PATH}
        enableLightningTo={WALLET_SETUP_PATH}
        model={{
          assets,
          assetsState: assetsResponse.data
            ? 'ready'
            : assetsResponse.isError
              ? 'unavailable'
              : 'loading',
          hasLightning: true,
          heldWithAssets: colored?.spendable ?? 0,
          incomingSats:
            Math.max(0, (vanilla?.future ?? 0) - (vanilla?.spendable ?? 0)) +
            closingSats(
              closingAccount(account),
              history?.transactions,
              undefined,
              channels
            ),
          lightningLimitSats: largestPaymentSats(channels),
          lightningOpeningSats: openingSats(channels),
          lightningSats: channelsResponse.data
            ? lightningBalanceSats(channels)
            : null,
          loading,
          movements,
          onchainSats: nodeOnchain == null ? null : nodeOnchain + trading.sats,
          separate: { sats: trading.sats, state: trading.state },
        }}
        onAddAsset={() =>
          dispatch(
            uiSliceActions.setModal({
              assetId: undefined,
              newAsset: true,
              type: 'deposit',
            })
          )
        }
        onMove={() => navigate(MOVE_FUNDS_PATH)}
        onReceive={() =>
          dispatch(
            uiSliceActions.setModal({ assetId: BTC_ASSET_ID, type: 'deposit' })
          )
        }
        onSend={() =>
          dispatch(
            uiSliceActions.setModal({ assetId: BTC_ASSET_ID, type: 'withdraw' })
          )
        }
        onSwap={() => navigate(swapEntryPath(mainnet))}
        panels={
          <>
            <NodePanel
              channels={channelsResponse.data?.channels}
              to={CHANNELS_PATH}
            />
            {(mainnet || testWallet) && (
              <MarketPanel
                activity={trading.activity}
                heldSats={trading.heldSats}
                onOpen={
                  testWallet ? () => saveNetwork(testWallet.key) : undefined
                }
                pendingSats={trading.pendingSats}
                readySats={trading.sats}
                to={marketEntryPath(mainnet)}
              />
            )}
          </>
        }
        separateWallet={
          mainnet
            ? { to: MAINNET_WALLET_PATH }
            : testWallet
              ? {
                  onClick: () => saveNetwork(testWallet.key),
                  to: P2P_BALANCE_PATH,
                }
              : undefined
        }
      />
      {details && (
        <AssetDetailsModal
          asset={details}
          isOpen
          network={network}
          onClose={() => setDetails(null)}
        />
      )}
    </>
  )
}
