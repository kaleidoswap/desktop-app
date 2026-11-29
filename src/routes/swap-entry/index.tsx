import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation } from 'react-router-dom'

import {
  bookHasOffers,
  lightningConnected,
  swapDestination,
} from '../../app/ia/routing'
import { desktopPathname, MAINNET_SWAP_PATH } from '../../app/router/paths'
import { useAppSelector } from '../../app/store/hooks'
import { marketApi } from '../trade/nostr-p2p/api'
import { useOptionalP2pSession } from '../trade/nostr-p2p/session'

/** One Swap entry. It waits for the book, then opens Nostr or the Lightning maker. */
export function Component() {
  const { t } = useTranslation()
  const mainnet = desktopPathname(useLocation().pathname) === MAINNET_SWAP_PATH
  const session = useOptionalP2pSession()
  const account = useAppSelector((state) => state.nodeSettings.data)
  const reachability = useAppSelector((state) => state.node.reachability)
  const nodeConnected = lightningConnected({
    accountName: account.name,
    reachability,
  })
  const running = session?.phase === 'running'
  const [offersExist, setOffersExist] = useState<boolean | null>(
    running ? null : false
  )

  useEffect(() => {
    if (!running) {
      setOffersExist(false)
      return
    }
    let live = true
    marketApi
      .book()
      .then((orders) => {
        if (live) setOffersExist(bookHasOffers(orders))
      })
      .catch(() => {
        if (live) setOffersExist(false)
      })
    return () => {
      live = false
    }
  }, [running])

  if (offersExist == null) {
    return (
      <p className="py-16 text-center text-content-secondary">
        {t('ia.swapChoosing')}
      </p>
    )
  }

  return (
    <Navigate
      replace
      to={swapDestination({ mainnet, nodeConnected, offersExist })}
    />
  )
}
