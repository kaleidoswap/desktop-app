import { CopyButton } from 'kaleido-ui'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useNavigate } from 'react-router-dom'

import { P2P_TRADE_PATH, TRADE_NOSTR_P2P_PATH } from '../../app/router/paths'
import {
  WalletOverview,
  WalletPage,
} from '../../components/Wallet/WalletOverview'
import { useAppDispatch, useAppSelector } from '../../app/store/hooks'
import { UTXOManagementModal } from '../../components/UTXOManagementModal'
import { useSettings } from '../../hooks/useSettings'
import { uiSliceActions } from '../../slices/ui/ui.slice'
import { marketApi } from '../trade/nostr-p2p/api'
import { heldWithAssets } from '../trade/nostr-p2p/notices'
import {
  fmtSats,
  fmtUnits,
  networkLabel,
  short,
} from '../trade/nostr-p2p/format'
import { usePoll } from '../trade/nostr-p2p/market/hooks'
import { useP2pSession } from '../trade/nostr-p2p/session'
import { WalletSwitch } from '../trade/nostr-p2p/WalletSwitch'

import { FaucetCard } from './FaucetCard'
import { IssueDialog } from './IssueDialog'
import { nodeWalletNetworkKey } from './networks'
import { bitcoinSummary } from './summary'

/**
 * The trading wallet: which one is open, what it holds, what can be done with it, and its history
 * on the app's own wallet screens (while the P2P app is open they read the trading wallet).
 */
export const Component = () => {
  const { t } = useTranslation()
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const { bitcoinUnit } = useSettings()
  const session = useP2pSession()
  const nodeAccount = useAppSelector((state) => state.nodeSettings.data)
  const canTransfer = Boolean(
    nodeAccount.name &&
    session.config &&
    session.config.key === nodeWalletNetworkKey(nodeAccount.network)
  )
  const balance = usePoll(marketApi.balance, 5_000)
  const info = usePoll(marketApi.info, 60_000)
  const trades = usePoll(marketApi.trades, 5_000)
  const held = heldWithAssets(trades.data ?? [])
  const settled = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!trades.data) return
    const ids = new Set(
      trades.data
        .filter((trade) => trade.status === 'settled')
        .map((trade) => `${trade.role}:${trade.id}`)
    )
    if (settled.current && [...ids].some((id) => !settled.current?.has(id)))
      void marketApi
        .refresh()
        .catch(() => undefined)
        .finally(() => balance.refresh())
    settled.current = ids
  }, [trades.data, balance])
  const [coins, setCoins] = useState(false)
  const [issue, setIssue] = useState(false)

  const btc = bitcoinSummary(balance.data)
  const coinSizes = balance.data?.btc_coins
  const assetList = balance.data?.assets
  const assets = [...(assetList ?? [])].sort((a, b) => b.total - a.total)

  return (
    <WalletPage
      action={
        <WalletSwitch
          onCreate={session.addWallet}
          onSelect={session.chooseWallet}
          selectedId={session.walletId}
          wallets={session.wallets}
        />
      }
      description={
        session.config &&
        `${networkLabel(session.config.network)} · ${t('p2pShell.onchain')}`
      }
    >
      <WalletOverview
        assets={assets.map((a) => ({
          amounts: [
            a.total == null ? null : fmtUnits(a.total, a.precision),
            a.spendable == null ? null : fmtUnits(a.spendable, a.precision),
          ],
          description: [a.ticker && a.name, a.schema, short(a.asset_id, 6)]
            .filter(Boolean)
            .join(' · '),
          id: a.asset_id,
          ticker: a.ticker || a.name,
        }))}
        assetsState={
          assetList
            ? 'ready'
            : balance.data || balance.error
              ? 'unavailable'
              : 'loading'
        }
        balance={
          balance.data && btc.ready != null
            ? `${fmtSats(btc.ready)} sats`
            : null
        }
        balanceDetails={
          <>
            {balance.data && btc.pending > 0 && (
              <span className="text-sm text-status-warning">
                {t('p2pWallet.pending', { sats: fmtSats(btc.pending) })}
              </span>
            )}
            {(held.sat > 0 || held.incomplete) && (
              <span
                className="text-sm text-content-secondary"
                title={t('p2pUx.heldHelp', {
                  defaultValue:
                    'Bitcoin locked to RGB assets you bought. It stays in this wallet and is not part of the spendable balance.',
                })}
              >
                {t('p2pUx.heldWithAssets', {
                  defaultValue: '{{n}} sats held with assets',
                  n: fmtSats(held.sat),
                })}
              </span>
            )}
            {coinSizes && (
              <div className="flex flex-col gap-2">
                <span className="text-sm text-content-secondary">
                  {t('p2pWallet.coins', { count: coinSizes.length })}
                </span>
                {coinSizes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {coinSizes.map((coin, i) => (
                      <span
                        className="rounded-md bg-surface-base px-2 py-1 font-mono text-xs text-content-secondary"
                        key={i}
                      >
                        {fmtSats(coin)}
                      </span>
                    ))}
                  </div>
                )}
                <span className="text-xs text-content-secondary">
                  {t('p2pWallet.coinsWhy')}
                </span>
              </div>
            )}
          </>
        }
        balanceLabel={t('p2pWallet.bitcoin')}
        balanceLoading={!balance.data && !balance.error}
        columns={[t('p2pWallet.total'), t('p2pWallet.spendable')]}
        emptyMessage={t('p2pHome.noAssets')}
        error={balance.error ?? info.error ?? undefined}
        footer={
          info.data?.npub && (
            <>
              <span>{t('p2pWallet.identity')}</span>
              <span className="font-mono text-content-secondary">
                {short(info.data.npub, 10)}
              </span>
              <CopyButton
                copiedAnnouncement={t('p2pWallet.copied')}
                copyLabel={t('p2pWallet.copyNpub')}
                failedMessage={t('mnemonicViewer.copyFailed')}
                label={t('p2pWallet.identity')}
                value={info.data.npub}
              />
            </>
          )
        }
        marketAction={{
          label: t('unified.market'),
          onClick: () => navigate(P2P_TRADE_PATH),
        }}
        onIssue={() => setIssue(true)}
        onManageCoins={() => setCoins(true)}
        onReceive={(assetId) =>
          dispatch(uiSliceActions.setModal({ assetId, type: 'deposit' }))
        }
        onRefresh={() => {
          void marketApi
            .refresh()
            .catch(() => undefined)
            .finally(() => {
              balance.refresh()
              info.refresh()
            })
        }}
        onSend={(assetId) =>
          dispatch(uiSliceActions.setModal({ assetId, type: 'withdraw' }))
        }
        transferAction={
          canTransfer
            ? {
                label: t('p2pMarket.funds.title2', 'Move funds'),
                onClick: () => navigate(`${TRADE_NOSTR_P2P_PATH}?funds=1`),
              }
            : undefined
        }
      />
      {session.config?.faucet_url &&
        assetList &&
        !balance.error &&
        btc.ready + btc.pending === 0 &&
        assets.every((a) => a.total === 0) && (
          <FaucetCard
            address={info.data?.address}
            faucetUrl={session.config.faucet_url}
            networkLabel={networkLabel(session.config.network)}
          />
        )}

      {coins && (
        <UTXOManagementModal
          bitcoinUnit={bitcoinUnit}
          onClose={() => {
            setCoins(false)
            balance.refresh()
          }}
        />
      )}
      <IssueDialog
        isOpen={issue}
        onClose={() => setIssue(false)}
        onIssued={() => balance.refresh()}
      />
    </WalletPage>
  )
}
