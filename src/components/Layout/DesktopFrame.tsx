import {
  DrawerFooter,
  DrawerNavItem,
  DrawerSection,
  DrawerSidebar,
  Icon,
  IconButton,
  KaleidoswapLogo,
  ToneBadge,
  useMediaQuery,
  type IconName,
} from 'kaleido-ui'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'
import { homePath, makerPath, marketEntryPath } from '../../app/ia/routing'
import {
  CHANNELS_PATH,
  KALEIDO_MIND_PATH,
  MAINNET_ACTIVITY_PATH,
  MAINNET_NODE_PATH,
  MAINNET_SETTINGS_PATH,
  P2P_ACTIVITY_PATH,
  P2P_NODE_PATH,
  P2P_SETTINGS_PATH,
  SETTINGS_PATH,
  WALLET_DASHBOARD_PATH,
  WALLET_HISTORY_DEPOSITS_PATH,
} from '../../app/router/paths'
import { useAppSelector } from '../../app/store/hooks'
import type { BitcoinNetwork } from '../../constants'
import { NetworkPicker } from '../../routes/p2p-home/NetworkPicker'
import {
  lastWalletContext,
  rememberWalletContext,
} from '../../routes/p2p-home/navigation'
import {
  rememberNodeWalletNetwork,
  useNodeConnected,
} from '../../routes/p2p-home/networks'
import { AppVersion } from '../AppVersion'
import { SupportModal } from '../SupportModal'
import { LanguagePicker } from './LanguagePicker'
import { NodeStatus } from './NodeStatus'

export type DesktopSection =
  'wallet' | 'market' | 'maker' | 'activity' | 'node' | 'settings' | 'mind'
type Context = 'mainnet' | 'test' | 'node'

interface Props {
  context: Context
  section: DesktopSection
  title?: string
  children: ReactNode
  headerActions?: ReactNode
  navigationLocked?: boolean
  setupNetwork?: BitcoinNetwork
  secondaryNav?: ReactNode
  onHelp?: () => void
}

interface Entry {
  section: DesktopSection
  to: string
  label: string
  icon: IconName
}

const drawerLabelClass =
  '[&>span:last-child]:min-w-0 [&>span:last-child]:whitespace-normal [&>span:last-child]:break-words [&>span:last-child]:text-left [&>span:last-child]:leading-tight'

export function DesktopFrame({
  context,
  section,
  title,
  children,
  headerActions,
  secondaryNav,
  onHelp,
  setupNetwork,
  navigationLocked = false,
}: Props) {
  const { t } = useTranslation()
  const location = useLocation()
  const [openAt, setOpenAt] = useState<string | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const desktop = useMediaQuery('(min-width: 48rem)')
  const [rail, setRail] = useState(() => {
    try {
      return localStorage.getItem('sidebarCollapsed') === 'true'
    } catch {
      return false
    }
  })
  const collapsed = desktop && rail
  const toggleRail = (value: boolean) => {
    setRail(value)
    try {
      localStorage.setItem('sidebarCollapsed', String(value))
    } catch {
      /* The rail still works when storage is unavailable. */
    }
  }
  const menuButton = useRef<HTMLButtonElement>(null)
  const mobileOpen = !navigationLocked && openAt === location.key
  const account = useAppSelector((state) => state.nodeSettings.data)
  const hasNode =
    context === 'node' && section !== 'mind' && Boolean(account.name)
  const walletContext = hasNode
    ? account.network === 'Mainnet'
      ? 'mainnet'
      : 'test'
    : context === 'node'
      ? lastWalletContext()
      : context
  const mainnet = walletContext === 'mainnet'
  const walletTo = hasNode ? WALLET_DASHBOARD_PATH : homePath(mainnet)
  // From the market too, a connected node opens straight on its channels.
  const nodeConnected = useNodeConnected(mainnet)
  const nodeTo =
    hasNode || nodeConnected
      ? CHANNELS_PATH
      : mainnet
        ? MAINNET_NODE_PATH
        : P2P_NODE_PATH
  const HeaderTitle =
    section === 'activity' || (section === 'wallet' && context !== 'node')
      ? 'h1'
      : 'strong'
  const primary: Entry[] = [
    {
      icon: 'account_balance_wallet',
      label: t('p2pShell.wallet'),
      section: 'wallet',
      to: walletTo,
    },
    {
      icon: 'bar_chart',
      label: t('marketNode.market'),
      section: 'market',
      to: marketEntryPath(mainnet),
    },
    {
      icon: 'hub',
      label: t('marketNode.node'),
      section: 'node',
      to: nodeTo,
    },
    {
      icon: 'history',
      label: t('unified.activity'),
      section: 'activity',
      to: hasNode
        ? WALLET_HISTORY_DEPOSITS_PATH
        : mainnet
          ? MAINNET_ACTIVITY_PATH
          : P2P_ACTIVITY_PATH,
    },
  ]
  const maker: Entry = {
    icon: 'payments',
    label: t('ia.maker'),
    section: 'maker',
    to: makerPath(mainnet),
  }
  const mind: Entry = {
    icon: 'smart_toy',
    label: t('navigation.kaleidoMind'),
    section: 'mind',
    to: KALEIDO_MIND_PATH,
  }
  const settings: Entry = {
    icon: 'settings',
    label: t('navigation.settings'),
    section: 'settings',
    to: hasNode
      ? SETTINGS_PATH
      : mainnet
        ? MAINNET_SETTINGS_PATH
        : P2P_SETTINGS_PATH,
  }

  const follow = (toWallet: boolean) => {
    setOpenAt(null)
    const fromNetwork = hasNode ? account.network : setupNetwork
    if (toWallet && !mainnet && fromNetwork)
      rememberNodeWalletNetwork(fromNetwork)
  }
  const renderEntry = (entry: Entry) => (
    <DrawerNavItem
      active={section === entry.section}
      asChild
      className={drawerLabelClass}
      icon={<Icon name={entry.icon} size="md" />}
      key={entry.section}
      label={
        entry.section === 'mind' ? (
          <span className="inline-flex items-center gap-2">
            {entry.label}
            <ToneBadge case="none" tone="secondary">
              {t('unified.beta')}
            </ToneBadge>
          </span>
        ) : (
          entry.label
        )
      }
      title={collapsed ? entry.label : undefined}
    >
      <Link
        onClick={() => {
          if (entry.section === 'mind') rememberWalletContext(walletContext)
          follow(
            ['wallet', 'market', 'maker', 'activity', 'mind'].includes(
              entry.section
            )
          )
        }}
        to={entry.to}
      />
    </DrawerNavItem>
  )

  const logo = (
    <Link
      aria-label={t('p2pShell.home')}
      className="rounded-md text-foreground focus-visible:outline-ring"
      onClick={() => follow(true)}
      to={walletTo}
    >
      <KaleidoswapLogo className="h-7 w-auto" title="" />
    </Link>
  )

  return (
    <div className="flex h-dvh min-w-0 flex-col overflow-hidden bg-background md:flex-row">
      <DrawerSidebar
        className={`z-40 h-auto w-full border-b md:h-full md:border-b-0 ${collapsed ? 'md:w-20' : 'md:w-60'}`}
        collapseLabel={t('navigation.collapseSidebar')}
        collapsed={collapsed}
        expandLabel={t('navigation.expandSidebar')}
        header={desktop ? logo : undefined}
        onCollapsedChange={desktop ? toggleRail : undefined}
        onKeyDown={(event) => {
          if (mobileOpen && event.key === 'Escape') {
            setOpenAt(null)
            menuButton.current?.focus()
          }
        }}
        ref={(element) => {
          if (element) element.inert = navigationLocked
        }}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-2 md:hidden">
          {logo}
          <IconButton
            aria-controls="desktop-navigation"
            aria-expanded={mobileOpen}
            className="md:hidden"
            icon={mobileOpen ? 'close' : 'menu'}
            label={t('navigation.menu')}
            onClick={() => setOpenAt(mobileOpen ? null : location.key)}
            ref={menuButton}
            type="button"
          />
        </div>
        <nav
          aria-label={t('p2pShell.menu')}
          className={`${mobileOpen ? 'flex' : 'hidden'} max-h-[65dvh] min-h-0 flex-col gap-4 overflow-y-auto md:flex md:max-h-none md:flex-1`}
          id="desktop-navigation"
        >
          <DrawerSection className="px-3">
            {primary.map(renderEntry)}
          </DrawerSection>
          <DrawerFooter className="px-3 md:mt-auto">
            {[maker, mind, settings].map(renderEntry)}
            <DrawerNavItem
              asChild
              className={drawerLabelClass}
              icon={<Icon name="help" size="md" />}
              label={t('navigation.helpSupport')}
            >
              <button
                className="w-full text-left"
                onClick={() => {
                  setOpenAt(null)
                  if (onHelp) onHelp()
                  else setHelpOpen(true)
                }}
                type="button"
              />
            </DrawerNavItem>
            {!collapsed && !navigationLocked && !setupNetwork && (
              <NodeStatus
                live={hasNode}
                onClick={() => follow(false)}
                to={nodeTo}
              />
            )}
            {!collapsed && (
              <AppVersion className="relative mx-auto mt-2 hidden w-fit md:block" />
            )}
          </DrawerFooter>
        </nav>
      </DrawerSidebar>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface-raised">
        <header className="relative z-30 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-divider/20 bg-surface-elevated px-3 py-2 sm:px-5">
          {title && (
            <HeaderTitle className="truncate text-sm font-semibold text-content-primary">
              {title}
            </HeaderTitle>
          )}
          <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">
            <div
              className="min-w-0"
              ref={(element) => {
                if (element) element.inert = navigationLocked
              }}
            >
              <NetworkPicker
                context={
                  context === 'node' && !hasNode ? walletContext : context
                }
                setupNetwork={setupNetwork}
              />
            </div>
            <LanguagePicker />
            {headerActions}
          </div>
        </header>
        {secondaryNav}
        <div className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">
          {children}
        </div>
      </main>
      {!onHelp && (
        <SupportModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} />
      )}
    </div>
  )
}
