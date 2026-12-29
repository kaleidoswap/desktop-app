import { useEffect, useState } from 'react'

import { availableSats, marketApi, type Balance } from './api'
import { useP2pWalletSession } from './session'
import { savedNetwork } from './wallets'

const NO_ASSETS: Balance['assets'] = []

/**
 * What the on-chain wallet holds, read from a node page. The node keeps answering the wallet
 * screens. One daemon serves every network, so a wallet left open on another one stays open.
 */
export function useTradingBalance(networkKey: string) {
  const [key] = useState(() => {
    const saved = savedNetwork()
    return saved === null || saved === networkKey ? networkKey : ''
  })
  const session = useP2pWalletSession(false, networkKey === key ? key : '')
  const running = session.phase === 'running'
  const [read, setRead] = useState<{
    account: string
    balance: Balance | null
  } | null>(null)

  useEffect(() => {
    if (!running) return
    let live = true
    const load = () =>
      marketApi.balance().then(
        (balance) => {
          if (live) setRead({ account: session.account, balance })
        },
        () => {
          if (live) setRead({ account: session.account, balance: null })
        }
      )
    void load()
    const id = setInterval(() => void load(), 15_000)
    return () => {
      live = false
      clearInterval(id)
    }
  }, [running, session.account])

  const current = running && read?.account === session.account ? read : null
  const state: 'none' | 'loading' | 'unavailable' | 'ready' = !session.config
    ? 'none'
    : running
      ? !current
        ? 'loading'
        : current.balance
          ? 'ready'
          : 'unavailable'
      : session.phase === 'loading' || session.phase === 'starting'
        ? 'loading'
        : session.phase === 'error'
          ? 'unavailable'
          : 'none'
  return {
    assets: current?.balance?.assets ?? NO_ASSETS,
    sats: availableSats(current?.balance ?? undefined),
    state,
  }
}
