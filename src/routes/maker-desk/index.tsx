import { Button, Card, CardDescription, CardHeader } from 'kaleido-ui'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'

import {
  desktopPathname,
  MAINNET_MAKER_PATH,
  P2P_MAKER_PATH,
} from '../../app/router/paths'
import { MakerSection } from '../trade/nostr-p2p/maker/MakerSection'
import {
  makerAvailableOn,
  makerBackend,
  type MakerView,
} from '../trade/nostr-p2p/maker/makerApi'
import { useOptionalP2pSession } from '../trade/nostr-p2p/session'

function SigningStatus({
  networkKey,
  network,
}: {
  networkKey: string
  network: string
}) {
  const { t } = useTranslation()
  const [view, setView] = useState<MakerView | null>(null)

  useEffect(() => {
    if (!makerAvailableOn(network)) return
    let live = true
    const backend = makerBackend(networkKey)
    const load = () => {
      void backend
        .view()
        .then((next) => {
          if (live) setView(next)
        })
        .catch(() => {
          if (live) setView(null)
        })
    }
    load()
    const id = window.setInterval(load, 5000)
    return () => {
      live = false
      window.clearInterval(id)
    }
  }, [network, networkKey])

  const online = Boolean(view?.signer.running || view?.mode === 'self_hosted')
  const signing = Boolean(view?.signer.running)
  return (
    <div
      className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-divider/40 bg-surface-elevated px-4 py-3"
      role="status"
    >
      <span
        className={`size-2.5 rounded-full ${online ? 'bg-status-success' : 'bg-status-danger'}`}
      />
      <strong className="text-sm text-content-primary">
        {online ? t('ia.makerOnline') : t('ia.makerOffline')}
      </strong>
      <span className="text-sm text-content-secondary">
        {signing ? t('ia.signingActive') : t('ia.signingInactive')}
      </span>
      <p className="basis-full text-sm text-content-secondary">
        {t('ia.makerStayOnline')}
      </p>
    </div>
  )
}

export function Component() {
  const { t } = useTranslation()
  const mainnet = desktopPathname(useLocation().pathname) === MAINNET_MAKER_PATH
  const session = useOptionalP2pSession()
  const network = session?.config?.network
  const networkKey = session?.config?.key

  if (mainnet || (network && !makerAvailableOn(network))) {
    return (
      <Card className="mx-auto w-full max-w-3xl">
        <CardHeader>
          <h1 className="text-subhead font-bold">{t('ia.maker')}</h1>
          <CardDescription>{t('ia.makerTestOnly')}</CardDescription>
        </CardHeader>
        <div className="px-6 pb-6">
          <Button asChild>
            <Link to={P2P_MAKER_PATH}>{t('unified.switchTest')}</Link>
          </Button>
        </div>
      </Card>
    )
  }

  if (!network || !networkKey) {
    return (
      <Card className="mx-auto w-full max-w-3xl">
        <CardHeader>
          <h1 className="text-subhead font-bold">{t('ia.maker')}</h1>
          <CardDescription>{t('ia.makerStayOnline')}</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-content-primary">
        {t('ia.maker')}
      </h1>
      <SigningStatus network={network} networkKey={networkKey} />
      <MakerSection network={network} networkKey={networkKey} />
    </div>
  )
}
