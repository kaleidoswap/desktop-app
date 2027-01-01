import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'kaleido-ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'

import { homePath } from '../../app/ia/routing'
import {
  desktopPathname,
  isNodeMarketPath,
  TRADE_NOSTR_P2P_PATH,
  P2P_TRADE_PATH,
  MAINNET_MARKET_PATH,
  KALEIDO_MIND_PATH,
  MAINNET_ACTIVITY_PATH,
  MAINNET_NODE_PATH,
  MOVE_FUNDS_PATH,
  WALLET_DASHBOARD_PATH,
  CREATEUTXOS_PATH,
  MAINNET_SETTINGS_PATH,
  MAINNET_PATH,
  P2P_ACTIVITY_PATH,
  P2P_NODE_PATH,
  P2P_SETTINGS_PATH,
  SETTINGS_PATH,
  WALLET_HISTORY_PATH,
  WALLET_INIT_PATH,
  WALLET_REMOTE_PATH,
  WALLET_RESTORE_PATH,
  WALLET_SETUP_PATH,
  WALLET_UNLOCK_PATH,
} from '../../app/router/paths'
import { useAppSelector } from '../../app/store/hooks'
import { type BitcoinNetwork, getNetworkDisplayName } from '../../constants'
import { useOptionalP2pSession } from '../trade/nostr-p2p/session'
import { saveNetwork } from '../trade/nostr-p2p/wallets'
import { rememberWalletContext, switchNetworkPath } from './navigation'
import {
  nodeWalletNetworkKey,
  useSelectedTestNetwork,
  useDesktopTestNetworks,
} from './networks'

export function NetworkPicker({
  className = '',
  context,
  setupNetwork,
}: {
  className?: string
  context?: 'mainnet' | 'test' | 'node'
  setupNetwork?: BitcoinNetwork
}) {
  const { t } = useTranslation()
  const { pathname: routePath, hash, search, state } = useLocation()
  const pathname = desktopPathname(routePath)
  const navigate = useNavigate()
  const session = useOptionalP2pSession()
  const account = useAppSelector((s) => s.nodeSettings.data)
  const networks = useDesktopTestNetworks(session?.networks)
  const selected = useSelectedTestNetwork(networks)
  const node = context === 'node' && !!account.name
  const nodeWizard =
    [
      WALLET_INIT_PATH,
      WALLET_REMOTE_PATH,
      WALLET_RESTORE_PATH,
      WALLET_UNLOCK_PATH,
    ].includes(pathname) ||
    (pathname === WALLET_SETUP_PATH &&
      new URLSearchParams(search).get('node') === 'local')
  const activeNetwork =
    node || (pathname === WALLET_UNLOCK_PATH && account.name)
      ? account.network
      : setupNetwork
  const mainnet = activeNetwork
    ? activeNetwork === 'Mainnet'
    : context === 'mainnet' || pathname.startsWith(`${MAINNET_PATH}/`)
  const shortTest = t('unified.test', { defaultValue: 'test' })
  const testOptions = networks.map((network) => ({
    title: `${network.label} · ${shortTest}`,
    value: network.key,
  }))
  const nodeKey = activeNetwork && nodeWalletNetworkKey(activeNetwork)
  if (
    activeNetwork &&
    nodeKey &&
    !mainnet &&
    !testOptions.some((option) => option.value === nodeKey)
  )
    testOptions.push({
      title: `${getNetworkDisplayName(activeNetwork)} · ${shortTest}`,
      value: nodeKey,
    })
  if (!networks.length)
    testOptions.push({
      title: t('unified.testNetworks', { defaultValue: 'Test networks' }),
      value: 'test',
    })
  const value = mainnet
    ? 'mainnet'
    : nodeKey
      ? nodeKey
      : (session?.config?.key ?? selected?.key ?? 'test')
  const options = [
    { title: 'Bitcoin Mainnet', value: 'mainnet' },
    ...testOptions,
  ]
  const [confirmMainnet, setConfirmMainnet] = useState(false)
  const applyNetwork = (key: string) => {
    if (networks.some((option) => option.key === key)) {
      if (session) session.setNetworkKey(key)
      else saveNetwork(key)
    }
    const nextMainnet = key === 'mainnet'
    if (
      pathname === KALEIDO_MIND_PATH ||
      pathname.startsWith(`${KALEIDO_MIND_PATH}/`) ||
      (pathname === WALLET_SETUP_PATH && !nodeWizard)
    ) {
      const walletContext = nextMainnet ? 'mainnet' : 'test'
      rememberWalletContext(walletContext)
      navigate(
        { hash, pathname: routePath, search },
        { replace: true, state: { ...state, walletContext } }
      )
    } else if (
      node &&
      [WALLET_DASHBOARD_PATH, MOVE_FUNDS_PATH, CREATEUTXOS_PATH].includes(
        pathname
      )
    ) {
      navigate(homePath(nextMainnet))
    } else if (
      node &&
      (pathname === WALLET_HISTORY_PATH ||
        pathname.startsWith(`${WALLET_HISTORY_PATH}/`))
    ) {
      navigate(nextMainnet ? MAINNET_ACTIVITY_PATH : P2P_ACTIVITY_PATH)
    } else if (node && isNodeMarketPath(pathname)) {
      const lightning =
        pathname !== TRADE_NOSTR_P2P_PATH ||
        new URLSearchParams(search).get('funds') === '1'
      navigate({
        pathname: nextMainnet ? MAINNET_MARKET_PATH : P2P_TRADE_PATH,
        search: lightning ? '?venue=lightning' : '',
      })
    } else if (
      pathname === P2P_TRADE_PATH ||
      pathname === MAINNET_MARKET_PATH
    ) {
      if (nextMainnet !== mainnet || !session)
        navigate({
          pathname: nextMainnet ? MAINNET_MARKET_PATH : P2P_TRADE_PATH,
          search,
        })
    } else if (node && pathname === SETTINGS_PATH) {
      navigate(nextMainnet ? MAINNET_SETTINGS_PATH : P2P_SETTINGS_PATH)
    } else if (node || nodeWizard) {
      navigate(nextMainnet ? MAINNET_NODE_PATH : P2P_NODE_PATH)
    } else if (nextMainnet !== mainnet) {
      navigate(switchNetworkPath(pathname, nextMainnet))
    } else if (!session && pathname !== P2P_NODE_PATH) {
      navigate(P2P_NODE_PATH)
    }
  }
  return (
    <>
      <Select
        onValueChange={(key) => {
          if (key === value) return
          if (key === 'mainnet' && value !== 'mainnet') {
            setConfirmMainnet(true)
            return
          }
          applyNetwork(key)
        }}
        value={value}
      >
        <SelectTrigger
          aria-label={t('p2pSettings.network', { defaultValue: 'Network' })}
          className={`min-h-9 ${className}`}
          compact
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          align="end"
          className="max-h-[var(--radix-select-content-available-height)]"
        >
          {options.map((option) => (
            <SelectItem
              key={option.value}
              textValue={option.title}
              value={option.value}
            >
              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden
                  className={`h-2 w-2 shrink-0 rounded-full ${option.value === 'mainnet' ? 'bg-status-success' : 'bg-secondary-content'}`}
                />
                {option.title}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {confirmMainnet && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
          role="presentation"
        >
          <div
            aria-labelledby="mainnet-confirm-title"
            aria-modal="true"
            className="flex w-full max-w-md flex-col gap-3 rounded-2xl bg-surface-base p-5"
            role="alertdialog"
          >
            <h2
              className="text-lg font-semibold text-content-primary"
              id="mainnet-confirm-title"
            >
              {t('p2pUx.mainnetTitle', {
                defaultValue: 'Switch to Bitcoin Mainnet?',
              })}
            </h2>
            <p className="text-sm text-content-secondary">
              {t('p2pUx.mainnetBody', {
                defaultValue:
                  'Mainnet uses real bitcoin. Test-network coins and offers are not on mainnet. Switch only if you mean to.',
              })}
            </p>
            <div className="flex justify-end gap-2">
              <button
                className="rounded-lg px-3 py-2 text-sm text-content-secondary"
                onClick={() => setConfirmMainnet(false)}
                type="button"
              >
                {t('p2pUx.mainnetStay', {
                  defaultValue: 'Stay on this network',
                })}
              </button>
              <button
                className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"
                onClick={() => {
                  setConfirmMainnet(false)
                  applyNetwork('mainnet')
                }}
                type="button"
              >
                {t('p2pUx.mainnetConfirm', {
                  defaultValue: 'Use Bitcoin Mainnet',
                })}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
