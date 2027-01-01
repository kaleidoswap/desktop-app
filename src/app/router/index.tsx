import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
  useLocation,
} from 'react-router-dom'

import { RootRoute } from '../../routes/root'

import {
  CHANNELS_PATH,
  CREATE_NEW_CHANNEL_PATH,
  ORDER_CHANNEL_PATH,
  WALLET_INIT_PATH,
  ROOT_PATH,
  SETTINGS_PATH,
  NWC_PATH,
  TRADE_PATH,
  TRADE_MARKET_MAKER_PATH,
  TRADE_MANUAL_PATH,
  P2P_WALLET_PATH,
  P2P_HOME_PATH,
  MAINNET_PATH,
  MAINNET_HOME_PATH,
  TRADE_NOSTR_P2P_PATH,
  TRADE_DCA_PATH,
  TRADE_LIMIT_PATH,
  WALLET_REMOTE_PATH,
  WALLET_SETUP_PATH,
  WALLET_RESTORE_PATH,
  WALLET_UNLOCK_PATH,
  MOVE_FUNDS_PATH,
  WALLET_DASHBOARD_PATH,
  WALLET_HISTORY_DEPOSITS_PATH,
  WALLET_HISTORY_PATH,
  WALLET_HISTORY_TRADES_PATH,
  WALLET_HISTORY_WITHDRAWALS_PATH,
  WALLET_HISTORY_ASSETS_PATH,
  WALLET_HISTORY_CHANNEL_ORDERS_PATH,
  CREATEUTXOS_PATH,
  KALEIDO_MIND_PATH,
  KALEIDO_MIND_BRAIN_PATH,
  KALEIDO_MIND_MODELS_PATH,
  KALEIDO_MIND_SKILLS_PATH,
  KALEIDO_MIND_CHAT_PATH,
  KALEIDO_MIND_AGENT_PATH,
} from './paths'

function WalletRedirect({ to }: { to: string }) {
  const { search, hash, state } = useLocation()
  return <Navigate replace state={state} to={{ hash, pathname: to, search }} />
}

export const router = createBrowserRouter([
  {
    lazy: () => import('../../routes/wallet-setup'),
    path: WALLET_SETUP_PATH,
  },
  {
    children: [
      { element: <WalletRedirect to={MAINNET_HOME_PATH} />, index: true },
      {
        lazy: () => import('../../routes/home'),
        path: 'home',
      },
      {
        lazy: () => import('../../routes/swap-entry'),
        path: 'swap',
      },
      {
        lazy: () => import('../../routes/maker-desk'),
        path: 'maker',
      },
      {
        lazy: async () => ({
          Component: (await import('../../routes/mainnet-wallet')).Component,
        }),
        path: 'wallet',
      },
      {
        lazy: () => import('../../routes/mainnet-wallet/settings'),
        path: 'settings',
      },
      {
        lazy: async () => ({
          Component: (await import('../../routes/mainnet-wallet')).Activity,
        }),
        path: 'activity',
      },
      {
        lazy: async () => ({
          Component: (await import('../../routes/p2p-home/node'))
            .TestNetworkGate,
        }),
        path: 'market',
      },
      {
        lazy: async () => ({
          Component: (await import('../../routes/p2p-home/node'))
            .TestNetworkGate,
        }),
        path: 'node',
      },
    ],
    lazy: async () => ({
      Component: (await import('../../routes/p2p-home')).MainnetShell,
    }),
    path: MAINNET_PATH,
  },
  {
    children: [
      { element: <WalletRedirect to={P2P_HOME_PATH} />, index: true },
      {
        children: [
          { lazy: () => import('../../routes/home'), path: 'home' },
          { lazy: () => import('../../routes/swap-entry'), path: 'swap' },
          { lazy: () => import('../../routes/maker-desk'), path: 'maker' },
          { lazy: () => import('../../routes/p2p-home/trade'), path: 'trade' },
          {
            lazy: () => import('../../routes/p2p-home/wallet'),
            path: 'wallet',
          },
          {
            lazy: () => import('../../routes/p2p-home/activity'),
            path: 'activity',
          },
          { lazy: () => import('../../routes/p2p-home/node'), path: 'node' },
          {
            lazy: () => import('../../routes/p2p-home/settings'),
            path: 'settings',
          },
        ],
        lazy: () => import('../../routes/p2p-home'),
      },
    ],
    path: P2P_WALLET_PATH,
  },
  {
    lazy: () => import('../../routes/wallet-init'),
    path: WALLET_INIT_PATH,
  },
  {
    lazy: () => import('../../routes/wallet-remote'),
    path: WALLET_REMOTE_PATH,
  },
  {
    lazy: () => import('../../routes/wallet-restore'),
    path: WALLET_RESTORE_PATH,
  },
  {
    lazy: () => import('../../routes/wallet-unlock'),
    path: WALLET_UNLOCK_PATH,
  },
  {
    children: [
      {
        lazy: () => import('../../routes/trade'),
        path: TRADE_PATH,
      },
      {
        lazy: () => import('../../routes/trade/market-maker'),
        path: TRADE_MARKET_MAKER_PATH,
      },
      {
        lazy: () => import('../../routes/trade/manual'),
        path: TRADE_MANUAL_PATH,
      },
      {
        lazy: () => import('../../routes/trade/nostr-p2p'),
        path: TRADE_NOSTR_P2P_PATH,
      },
      {
        lazy: () => import('../../routes/trade/dca'),
        path: TRADE_DCA_PATH,
      },
      {
        lazy: () => import('../../routes/trade/limit-orders'),
        path: TRADE_LIMIT_PATH,
      },
      {
        lazy: () => import('../../routes/settings'),
        path: SETTINGS_PATH,
      },
      {
        lazy: () => import('../../routes/nwc'),
        path: NWC_PATH,
      },
      {
        lazy: () => import('../../routes/wallet-dashboard'),
        path: WALLET_DASHBOARD_PATH,
      },
      {
        lazy: () => import('../../routes/move-funds'),
        path: MOVE_FUNDS_PATH,
      },
      {
        children: [
          {
            element: <Navigate replace to={WALLET_HISTORY_DEPOSITS_PATH} />,
            index: true,
          },
          {
            lazy: () => import('../../routes/wallet-history/deposits'),
            path: WALLET_HISTORY_DEPOSITS_PATH,
          },
          {
            lazy: () => import('../../routes/wallet-history/withdrawals'),
            path: WALLET_HISTORY_WITHDRAWALS_PATH,
          },
          {
            lazy: () => import('../../routes/wallet-history/swaps'),
            path: WALLET_HISTORY_TRADES_PATH,
          },
          {
            lazy: () => import('../../routes/wallet-history/assets'),
            path: WALLET_HISTORY_ASSETS_PATH,
          },
          {
            lazy: () => import('../../routes/wallet-history/channel-orders'),
            path: WALLET_HISTORY_CHANNEL_ORDERS_PATH,
          },
        ],
        lazy: () => import('../../routes/wallet-history'),
        path: WALLET_HISTORY_PATH,
      },
      {
        lazy: () => import('../../routes/create-new-channel'),
        path: CREATE_NEW_CHANNEL_PATH,
      },
      {
        lazy: () => import('../../routes/createutxos'),
        path: CREATEUTXOS_PATH,
      },
      {
        children: [
          {
            index: true,
            lazy: () => import('../../routes/kaleido-mind/chat'),
          },
          {
            lazy: () => import('../../routes/kaleido-mind/chat'),
            path: KALEIDO_MIND_CHAT_PATH,
          },
          {
            lazy: () => import('../../routes/kaleido-mind/brain'),
            path: KALEIDO_MIND_BRAIN_PATH,
          },
          {
            lazy: () => import('../../routes/kaleido-mind/models'),
            path: KALEIDO_MIND_MODELS_PATH,
          },
          {
            lazy: () => import('../../routes/kaleido-mind/skills'),
            path: KALEIDO_MIND_SKILLS_PATH,
          },
          {
            lazy: () => import('../../routes/kaleido-mind/agent'),
            path: KALEIDO_MIND_AGENT_PATH,
          },
        ],
        lazy: () => import('../../routes/kaleido-mind'),
        path: KALEIDO_MIND_PATH,
      },
      {
        lazy: () => import('../../routes/channels'),
        path: CHANNELS_PATH,
      },
      {
        lazy: () => import('../../routes/order-new-channel'),
        path: ORDER_CHANNEL_PATH,
      },
    ],
    element: <RootRoute />,
    path: ROOT_PATH,
  },
])

export const Router = () => <RouterProvider router={router} />
