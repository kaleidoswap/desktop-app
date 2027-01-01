import { Button, Icon } from 'kaleido-ui'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { largestPaymentSats } from '../../app/ia/liquidity'
import {
  CREATE_NEW_CHANNEL_PATH,
  ORDER_CHANNEL_PATH,
  SETTINGS_PATH,
} from '../../app/router/paths'
import { useAppSelector } from '../../app/store/hooks'
import { BackupModal } from '../../components/BackupModal'
import { InfoModal } from '../../components/ChannelCard'
import { CloseChannelModal } from '../../components/CloseChannelModal'
import { IssueAssetModal } from '../../components/IssueAssetModal'
import { PeerManagementModal } from '../../components/PeerManagementModal'
import { UTXOManagementModal } from '../../components/UTXOManagementModal'
import { AssetIcon, BitcoinIcon } from '../../components/Wallet/AssetIcon'
import { getNetworkDisplayName } from '../../constants'
import { formatBitcoinAmount } from '../../helpers/number'
import { useBackup } from '../../hooks/useBackup'
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard'
import { useSettings } from '../../hooks/useSettings'
import { type Channel, nodeApi } from '../../slices/nodeApi/nodeApi.slice'
import { summarizeChannelBalances } from '../../utils/channelBalances'
import {
  getAllRgbAssets,
  rgbIconTicker,
  type WalletRgbAsset,
} from '../../utils/rgbUtils'
import { fmtUnits, short } from '../trade/nostr-p2p/format'

import {
  CHANNEL_SORTS,
  type ChannelFilter,
  type ChannelSort,
  channelState,
  listedChannels,
  matchesFilter,
} from './list'

const card = 'rounded-2xl bg-surface-card p-5'
const POLL_MS = 15_000

export const Component = () => {
  const { t, i18n } = useTranslation()
  const { bitcoinUnit } = useSettings()
  const account = useAppSelector((state) => state.nodeSettings.data)
  const { network } = account
  const reachable = useAppSelector(
    (state) => state.node.reachability === 'reachable'
  )
  const channelsQuery = nodeApi.useListChannelsQuery(undefined, {
    pollingInterval: POLL_MS,
    refetchOnMountOrArgChange: true,
  })
  const { data: assetList, refetch: refetchAssets } =
    nodeApi.endpoints.listAssets.useQuery()
  const { data: nodeInfo } = nodeApi.useNodeInfoQuery()
  const { data: chain } = nodeApi.useNetworkInfoQuery(undefined, {
    pollingInterval: 30_000,
  })
  const backup = useBackup({ nodeSettings: account })
  const [loadPeers, peers] = nodeApi.endpoints.listPeers.useLazyQuery({
    pollingInterval: 30_000,
  })
  const { copied, copy } = useCopyToClipboard()
  const [details, setDetails] = useState<Channel | null>(null)
  const [closing, setClosing] = useState<Channel | null>(null)
  const [tool, setTool] = useState<'peers' | 'coins' | 'issue' | null>(null)
  const [filter, setFilter] = useState<ChannelFilter>('all')
  const [sort, setSort] = useState<ChannelSort>('capacityHighToLow')

  useEffect(() => {
    void loadPeers()
  }, [loadPeers])

  const channels = channelsQuery.data?.channels ?? []
  const assets = getAllRgbAssets(assetList)
  const { inboundSat, outboundSat } = summarizeChannelBalances(
    channels.filter((channel) => channel.is_usable)
  )
  const paymentLimit = largestPaymentSats(channels)
  const unit = bitcoinUnit === 'SAT' ? 'sats' : bitcoinUnit
  const btc = (sats: number) => formatBitcoinAmount(sats, bitcoinUnit)
  const assetOf = (channel: Channel): WalletRgbAsset | undefined =>
    assets.find((asset) => asset.asset_id === channel.asset_id)
  const peerCount = peers.data?.peers?.length

  const listed = listedChannels(channels, filter, sort)
  const filters: [ChannelFilter, string][] = [
    ['all', t('channels.all')],
    ['bitcoin', t('channels.bitcoin')],
    ['assets', t('marketNode.assetChannels')],
    ['attention', t('marketNode.needAttention')],
    ['public', t('channels.public')],
    ['private', t('channels.private')],
  ]
  const count = (id: ChannelFilter) =>
    channels.filter((channel) => matchesFilter(channel, id)).length

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      {channelsQuery.isError && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-status-warning-subtle px-6 py-4 text-sm text-content-primary"
          role="alert"
        >
          {t('ux.dataUnavailable')}
          <Button
            onClick={() => void channelsQuery.refetch()}
            size="sm"
            type="button"
            variant="surface"
          >
            {t('trade.connectionIssues.retryConnection')}
          </Button>
        </div>
      )}

      <section
        aria-label={t('ia.lightning')}
        className={`${card} flex flex-wrap items-center justify-between gap-6`}
      >
        <dl className="flex flex-1 flex-wrap gap-x-16 gap-y-4">
          {(
            [
              ['lightningView.canSend', outboundSat],
              ['lightningView.canReceive', inboundSat],
              ...(paymentLimit > 0 && paymentLimit < outboundSat * 0.9
                ? [['ux.paymentLimit', paymentLimit] as const]
                : []),
            ] as const
          ).map(([key, sats]) => (
            <div key={key}>
              <dt className="text-sm text-content-secondary">{t(key)}</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums text-content-primary">
                {channelsQuery.data ? btc(sats) : '—'}{' '}
                <span className="text-sm">{unit}</span>
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-2.5">
          <Button asChild variant="surface">
            <Link to={CREATE_NEW_CHANNEL_PATH}>
              {t('marketNode.openChannel')}
            </Link>
          </Button>
          <Button asChild>
            <Link to={ORDER_CHANNEL_PATH}>
              <Icon name="add" size="sm" />
              {t('lightningView.addCapacity')}
            </Link>
          </Button>
        </div>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section aria-labelledby="lightning-channels" className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              className="text-lg font-bold text-content-primary"
              id="lightning-channels"
            >
              {t('lightningView.channels')}
            </h2>
            {channels.length > 1 && (
              <label className="flex items-center gap-2 text-sm text-content-secondary">
                {t('channels.sortBy')}
                <select
                  className="h-9 rounded-lg bg-surface-overlay px-2.5 text-sm text-content-primary"
                  onChange={(event) =>
                    setSort(event.target.value as ChannelSort)
                  }
                  value={sort}
                >
                  {CHANNEL_SORTS.map((id) => (
                    <option key={id} value={id}>
                      {t(`channels.${id}`)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {channels.length > 0 && (
            <div
              aria-label={t('channels.filter')}
              className="mt-3 flex flex-wrap gap-1.5"
              role="group"
            >
              {filters
                .filter(
                  ([id]) => id === 'all' || id === filter || count(id) > 0
                )
                .map(([id, label]) => (
                  <button
                    aria-pressed={filter === id}
                    className={`h-9 rounded-lg px-3 text-sm font-medium transition-colors ${
                      filter === id
                        ? 'bg-primary/15 text-brand'
                        : 'bg-surface-overlay text-content-primary hover:bg-surface-high'
                    }`}
                    key={id}
                    onClick={() => setFilter(id)}
                    type="button"
                  >
                    {label}{' '}
                    <span className="tabular-nums opacity-80">{count(id)}</span>
                  </button>
                ))}
            </div>
          )}
          {!channelsQuery.data ? (
            <p className="mt-3 text-sm text-content-secondary" role="status">
              {channelsQuery.isError
                ? t('ux.dataUnavailable')
                : t('common.loading')}
            </p>
          ) : channels.length === 0 ? (
            <p className="mt-3 text-sm text-content-secondary">
              {t('lightningView.noChannels')}
            </p>
          ) : listed.length === 0 ? (
            <p className="mt-3 text-sm text-content-secondary">
              {t('channels.noChannelsMatchFilters')}
            </p>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {listed.map((channel) => (
                <ChannelRow
                  asset={assetOf(channel)}
                  btc={(sats) => `${btc(sats)} ${unit}`}
                  channel={channel}
                  iconTicker={
                    channel.asset_id
                      ? rgbIconTicker(
                          channel.asset_id,
                          assetOf(channel)?.ticker ?? '',
                          network
                        )
                      : ''
                  }
                  key={channel.channel_id}
                  onClose={() => setClosing(channel)}
                  onDetails={() => setDetails(channel)}
                />
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="node-panel"
          className={`${card} flex flex-col gap-3.5 text-sm`}
        >
          <div className="flex items-center justify-between gap-3">
            <h2
              className="text-lg font-bold text-content-primary"
              id="node-panel"
            >
              {t('marketNode.yourNode')}
            </h2>
            <span
              aria-hidden
              className={`size-2.5 rounded-full ${reachable ? 'bg-status-success' : 'bg-status-warning'}`}
            />
          </div>
          <dl className="flex flex-col gap-2.5">
            {account.name && (
              <Fact label={t('marketNode.name')}>{account.name}</Fact>
            )}
            <Fact label={t('marketNode.network')}>
              {getNetworkDisplayName(network)}
            </Fact>
            <Fact label={t('lightningView.nodeId')}>
              {nodeInfo?.pubkey ? (
                <button
                  aria-label={t('lightningView.copyId')}
                  className="flex items-center gap-1.5 font-mono text-xs text-content-primary hover:text-brand"
                  onClick={() => void copy(nodeInfo.pubkey ?? '')}
                  title={nodeInfo.pubkey}
                  type="button"
                >
                  {short(nodeInfo.pubkey, 5)}
                  <Icon name={copied ? 'check' : 'content_copy'} size="sm" />
                </button>
              ) : (
                '—'
              )}
            </Fact>
            <Fact label={t('marketNode.block')}>
              {chain?.height
                ? chain.height.toLocaleString(i18n.resolvedLanguage)
                : '—'}
            </Fact>
          </dl>
          <div className="flex flex-col gap-1.5">
            <ToolButton onClick={() => setTool('peers')} value={peerCount}>
              {t('lightningView.peers')}
            </ToolButton>
            <ToolButton onClick={() => setTool('coins')}>
              {t('lightningView.coins')}
            </ToolButton>
            <ToolButton onClick={() => setTool('issue')}>
              {t('lightningView.issue')}
            </ToolButton>
          </div>
          <Link
            className="font-medium text-brand hover:underline"
            to={SETTINGS_PATH}
          >
            {t('lightningView.nodeSettings')}
          </Link>
          <div className="flex flex-col gap-2.5 border-t border-divider/15 pt-3.5">
            <p className="text-content-secondary">
              {t('marketNode.backupHint')}
            </p>
            <Button
              onClick={() => backup.setShowBackupModal(true)}
              size="sm"
              type="button"
              variant="surface"
            >
              {t('marketNode.backup')}
            </Button>
          </div>
        </section>
      </div>

      <BackupModal
        backupPath={backup.backupPath}
        control={backup.control}
        formState={backup.formState}
        isBackupInProgress={backup.isBackupInProgress}
        onClose={() => backup.setShowBackupModal(false)}
        onSelectFolder={backup.selectBackupFolder}
        onSubmit={backup.handleSubmit(backup.handleBackup)}
        setValue={backup.control.setValue}
        showModal={backup.showBackupModal}
      />
      {details && (
        <InfoModal
          asset={assetOf(details)}
          bitcoinUnit={bitcoinUnit}
          channel={details}
          isOpen
          onClose={() => setDetails(null)}
        />
      )}
      {closing && (
        <CloseChannelModal
          channelId={closing.channel_id ?? ''}
          isOpen
          onClose={() => setClosing(null)}
          onSuccess={() => void channelsQuery.refetch()}
          peerPubkey={closing.peer_pubkey ?? ''}
        />
      )}
      {tool === 'peers' && (
        <PeerManagementModal
          onClose={() => {
            setTool(null)
            void loadPeers()
          }}
        />
      )}
      {tool === 'coins' && (
        <UTXOManagementModal
          bitcoinUnit={bitcoinUnit}
          onClose={() => setTool(null)}
        />
      )}
      {tool === 'issue' && (
        <IssueAssetModal
          onClose={() => setTool(null)}
          onSuccess={() => void refetchAssets()}
        />
      )}
    </div>
  )
}

function Fact({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-content-secondary">{label}</dt>
      <dd className="min-w-0 truncate font-medium tabular-nums text-content-primary">
        {children}
      </dd>
    </div>
  )
}

function ToolButton({
  children,
  onClick,
  value,
}: {
  children: ReactNode
  onClick: () => void
  value?: number
}) {
  return (
    <button
      className="flex min-h-10 items-center justify-between gap-3 rounded-lg bg-surface-overlay px-3 text-left font-medium text-content-primary transition-colors hover:bg-surface-high"
      onClick={onClick}
      type="button"
    >
      {children}
      <span className="flex items-center gap-1 tabular-nums text-content-secondary">
        {value}
        <Icon name="chevron_right" size="sm" />
      </span>
    </button>
  )
}

function ChannelRow({
  asset,
  btc,
  channel,
  iconTicker,
  onClose,
  onDetails,
}: {
  asset?: WalletRgbAsset
  btc: (sats: number) => string
  channel: Channel
  iconTicker: string
  onClose: () => void
  onDetails: () => void
}) {
  const { t } = useTranslation()
  const isAsset = !!channel.asset_id
  const send = isAsset
    ? (channel.asset_local_amount ?? 0)
    : Math.floor((channel.outbound_balance_msat ?? 0) / 1000)
  const receive = isAsset
    ? (channel.asset_remote_amount ?? 0)
    : Math.floor((channel.inbound_balance_msat ?? 0) / 1000)
  // Without the precision the raw number could be off by orders of magnitude.
  const show = (value: number) =>
    !isAsset
      ? btc(value)
      : asset
        ? `${fmtUnits(value, asset.precision ?? 0)} ${asset.ticker}`
        : '—'
  const total = send + receive
  const share = total > 0 ? (send / total) * 100 : 0
  const name = isAsset
    ? (asset?.ticker ?? t('withdrawModal.main.labels.unknownAsset'))
    : 'Bitcoin'
  const peer =
    channel.peer_alias ||
    (channel.peer_pubkey ? `${channel.peer_pubkey.slice(0, 10)}…` : '')
  const status = channelState(channel)

  return (
    <li className="rounded-xl bg-surface-overlay px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-3.5">
        {isAsset ? <AssetIcon ticker={iconTicker} /> : <BitcoinIcon />}
        <div className="min-w-0 flex-1">
          <p className="font-medium text-content-primary">{name}</p>
          <p className="truncate text-sm text-content-secondary">
            {peer && `${peer} · `}
            <span
              className={
                status === 'active' ? undefined : 'text-status-warning'
              }
            >
              {t(`lightningView.status.${status}`)}
            </span>
          </p>
        </div>
        <button
          className="rounded-lg px-3 py-1.5 text-sm text-content-secondary transition-colors hover:bg-surface-high hover:text-content-primary disabled:hidden"
          disabled={status === 'closing'}
          onClick={onClose}
          type="button"
        >
          {t('lightningView.close')}
        </button>
        <button
          className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium text-content-primary transition-colors hover:bg-surface-high"
          onClick={onDetails}
          type="button"
        >
          {t('receiveView.details')}
          <Icon name="chevron_right" size="sm" />
        </button>
      </div>
      <div aria-hidden className="mt-3 flex h-2 gap-0.5">
        <span
          className={`rounded-full ${isAsset ? 'bg-primary' : 'bg-network-lightning'}`}
          style={{ width: `${share}%` }}
        />
        <span className="flex-1 rounded-full bg-surface-high" />
      </div>
      <div className="mt-2.5 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
        <span className="text-content-primary">
          {t('lightningView.canSendAmount', { amount: show(send) })}
        </span>
        <span className="text-content-secondary">
          {t('lightningView.canReceiveAmount', { amount: show(receive) })}
        </span>
      </div>
    </li>
  )
}
