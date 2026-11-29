import {
  Button,
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  PageHeader,
} from 'kaleido-ui'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  desktopPathname,
  MAINNET_NODE_PATH,
  P2P_NODE_PATH,
  P2P_TRADE_PATH,
  CHANNELS_PATH,
  ORDER_CHANNEL_PATH,
  WALLET_SETUP_PATH,
} from '../../app/router/paths'
import { useAppDispatch, useAppSelector } from '../../app/store/hooks'
import { EnableLightningCard } from '../../components/Lightning/EnableLightningCard'
import { getNetworkDisplayName } from '../../constants'
import { setAppMode } from '../../slices/settings/settings.slice'
import { useSavedNodeAccountsQuery } from '../../slices/nodeAccounts'
import {
  nodeWalletNetworkKey,
  useSelectedTestNetwork,
  useDesktopTestNetworks,
} from './networks'

export function TestNetworkGate() {
  const pathname = desktopPathname(useLocation().pathname)
  const { t } = useTranslation()
  const node = pathname === MAINNET_NODE_PATH
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col items-start gap-5">
      <PageHeader
        className="max-w-xl"
        description={
          node
            ? t('unified.nodeTestOnly', {
                defaultValue:
                  'Run a local RGB Lightning node or connect to a remote node on a test network.',
              })
            : t('unified.marketTestOnly', {
                defaultValue:
                  'Find and publish offers via Nostr. On test networks, trades settle on-chain using your separate trading wallet.',
              })
        }
        title={
          node
            ? t('unified.node', { defaultValue: 'Lightning node' })
            : t('unified.market', { defaultValue: 'P2P market' })
        }
        variant="page"
      />
      <Button asChild>
        <Link to={node ? P2P_NODE_PATH : P2P_TRADE_PATH}>
          {t('unified.switchTest', { defaultValue: 'Switch to test networks' })}
        </Link>
      </Button>
    </section>
  )
}

export function Component() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const account = useAppSelector((s) => s.nodeSettings.data)
  const reachable = useAppSelector((s) => s.node.reachability === 'reachable')
  const { data: savedAccounts = [] } = useSavedNodeAccountsQuery()
  const networks = useDesktopTestNetworks()
  const selected = useSelectedTestNetwork(networks)
  const connected =
    account.name &&
    account.network !== 'Mainnet' &&
    reachable &&
    (!selected || selected.key === nodeWalletNetworkKey(account.network))
  const activateNode = () => dispatch(setAppMode('both'))
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col items-start gap-5">
      <PageHeader
        className="sr-only"
        title={t('ia.lightning', { defaultValue: 'Lightning' })}
        variant="page"
      />
      {connected ? (
        <>
          <Button
            asChild
            className="h-auto min-h-11 max-w-full whitespace-normal py-2 text-left [overflow-wrap:anywhere]"
          >
            <Link onClick={activateNode} to={CHANNELS_PATH}>
              {t('unified.openNode', {
                defaultValue: 'Open {{name}} · {{network}}',
                name: account.name,
                network: getNetworkDisplayName(account.network),
              })}
            </Link>
          </Button>
          <Card className="w-full">
            <CardHeader>
              <h2 className="text-subhead font-bold">
                {t('ia.buyChannelTitle')}
              </h2>
              <CardDescription>{t('ia.buyChannelBody')}</CardDescription>
            </CardHeader>
            <CardFooter className="flex-wrap gap-2">
              <Button asChild>
                <Link to={ORDER_CHANNEL_PATH}>{t('ia.buyChannelAction')}</Link>
              </Button>
            </CardFooter>
          </Card>
        </>
      ) : (
        <EnableLightningCard />
      )}
      <Card className="w-full" id="lightning-accounts">
        <CardHeader>
          <h2 className="text-subhead font-bold">{t('ia.manageLightning')}</h2>
        </CardHeader>
        <CardFooter className="flex-wrap gap-2">
          {savedAccounts.map(({ name }) => {
            const isConnected = reachable && name === account.name
            return (
              <Button
                key={name}
                onClick={() => {
                  activateNode()
                  navigate(isConnected ? CHANNELS_PATH : WALLET_SETUP_PATH, {
                    state: { selectNodeAccount: name, walletContext: 'test' },
                  })
                }}
                size="sm"
                type="button"
                variant="surface"
              >
                <span
                  className={`size-2 rounded-full ${isConnected ? 'bg-status-success' : 'border border-content-tertiary'}`}
                />
                {name}
              </Button>
            )
          })}
          <Button
            onClick={() =>
              navigate(WALLET_SETUP_PATH, { state: { walletContext: 'test' } })
            }
            size="sm"
            type="button"
            variant="quiet"
          >
            {t('ia.manageLightning')}
          </Button>
        </CardFooter>
      </Card>
    </section>
  )
}
