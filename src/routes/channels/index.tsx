import { Button, Icon, type IconName } from 'kaleido-ui'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { largestPaymentSats } from '../../app/ia/liquidity'
import {
  CREATE_NEW_CHANNEL_PATH,
  ORDER_CHANNEL_PATH,
  SETTINGS_PATH,
} from '../../app/router/paths'
import { useAppSelector } from '../../app/store/hooks'
import { InfoModal } from '../../components/ChannelCard'
import { CloseChannelModal } from '../../components/CloseChannelModal'
import { IssueAssetModal } from '../../components/IssueAssetModal'
import { PeerManagementModal } from '../../components/PeerManagementModal'
import { UTXOManagementModal } from '../../components/UTXOManagementModal'
import { AssetIcon, BitcoinIcon } from '../../components/Wallet/AssetIcon'
import { formatBitcoinAmount } from '../../helpers/number'
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard'
import { useSettings } from '../../hooks/useSettings'
import { type Channel, nodeApi } from '../../slices/nodeApi/nodeApi.slice'
import { summarizeChannelBalances } from '../../utils/channelBalances'
import {
  getAllRgbAssets,
  rgbIconTicker,
  type WalletRgbAsset,
} from '../../utils/rgbUtils'
import { fmtUnits } from '../trade/nostr-p2p/format'

const card = 'rounded-2xl bg-surface-card p-6'
const POLL_MS = 15_000

export const Component = () => {
  const { t } = useTranslation()
  const { bitcoinUnit } = useSettings()
  const network = useAppSelector((state) => state.nodeSettings.data.network)
  const channelsQuery = nodeApi.useListChannelsQuery(undefined, {
    pollingInterval: POLL_MS,
    refetchOnMountOrArgChange: true,
  })
  const { data: assetList, refetch: refetchAssets } =
    nodeApi.endpoints.listAssets.useQuery()
  const { data: nodeInfo } = nodeApi.useNodeInfoQuery()
  const [loadPeers, peers] = nodeApi.endpoints.listPeers.useLazyQuery()
  const { copied, copy } = useCopyToClipboard()
  const [details, setDetails] = useState<Channel | null>(null)
  const [closing, setClosing] = useState<Channel | null>(null)
  const [tool, setTool] = useState<'node' | 'peers' | 'coins' | 'issue' | null>(
    null
  )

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

  const tools: {
    id: 'node' | 'peers' | 'coins' | 'issue'
    icon: IconName
    title: string
    hint: string
  }[] = [
    {
      hint: t('lightningView.nodeHint'),
      icon: 'hub',
      id: 'node',
      title: t('lightningView.node'),
    },
    {
      hint:
        peerCount === undefined
          ? t('lightningView.peersHint')
          : t('lightningView.peersConnected', { count: peerCount }),
      icon: 'link',
      id: 'peers',
      title: t('lightningView.peers'),
    },
    {
      hint: t('lightningView.coinsHint'),
      icon: 'layers',
      id: 'coins',
      title: t('lightningView.coins'),
    },
    {
      hint: t('lightningView.issueHint'),
      icon: 'token',
      id: 'issue',
      title: t('lightningView.issue'),
    },
  ]

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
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
              <dd className="mt-1 text-3xl font-bold tabular-nums text-content-primary">
                {channelsQuery.data ? btc(sats) : '—'}{' '}
                <span className="text-base">{unit}</span>
              </dd>
            </div>
          ))}
        </dl>
        <Button asChild size="lg">
          <Link to={ORDER_CHANNEL_PATH}>
            <Icon name="add" size="sm" />
            {t('lightningView.addCapacity')}
          </Link>
        </Button>
      </section>

      <section aria-labelledby="lightning-channels" className={card}>
        <h2
          className="text-lg font-bold text-content-primary"
          id="lightning-channels"
        >
          {t('lightningView.channels')}
        </h2>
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
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {channels.map((channel) => (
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

      <section aria-labelledby="lightning-advanced" className={card}>
        <h2
          className="text-lg font-bold text-content-primary"
          id="lightning-advanced"
        >
          {t('lightningView.advanced')}
        </h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {tools.map((item) => (
            <button
              aria-expanded={item.id === 'node' ? tool === 'node' : undefined}
              className="flex items-center gap-4 rounded-xl bg-surface-overlay px-5 py-4 text-left transition-colors hover:bg-surface-high"
              key={item.id}
              onClick={() =>
                setTool(item.id === 'node' && tool === 'node' ? null : item.id)
              }
              type="button"
            >
              <Icon
                className="text-content-secondary"
                name={item.icon}
                size="sm"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-content-primary">
                  {item.title}
                </span>
                <span className="block text-sm text-content-secondary">
                  {item.hint}
                </span>
              </span>
              <Icon
                name={
                  item.id === 'node' && tool === 'node'
                    ? 'expand_more'
                    : 'chevron_right'
                }
                size="sm"
              />
            </button>
          ))}
        </div>
        {tool === 'node' && (
          <div className="mt-3 rounded-xl bg-surface-overlay px-5 py-4 text-sm">
            <p className="text-content-secondary">
              {t('lightningView.nodeId')}
            </p>
            <p className="mt-1 break-all font-mono text-xs text-content-primary">
              {nodeInfo?.pubkey ?? '—'}
            </p>
            <div className="mt-3 flex flex-wrap gap-5">
              {nodeInfo?.pubkey && (
                <button
                  className="font-medium text-brand hover:underline"
                  onClick={() => void copy(nodeInfo.pubkey ?? '')}
                  type="button"
                >
                  {t(
                    copied
                      ? 'depositModal.step2.actions.copied'
                      : 'lightningView.copyId'
                  )}
                </button>
              )}
              <Link
                className="font-medium text-brand hover:underline"
                to={SETTINGS_PATH}
              >
                {t('lightningView.nodeSettings')}
              </Link>
              <Link
                className="font-medium text-brand hover:underline"
                to={CREATE_NEW_CHANNEL_PATH}
              >
                {t('ia.openChannelManual')}
              </Link>
            </div>
          </div>
        )}
      </section>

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
  const status = channel.is_usable
    ? 'active'
    : channel.ready
      ? 'offline'
      : 'opening'

  return (
    <li className="rounded-xl bg-surface-overlay p-5">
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
          className="rounded-lg px-3 py-1.5 text-sm text-content-secondary transition-colors hover:bg-surface-high hover:text-content-primary"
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
      <div aria-hidden className="mt-4 flex h-2 gap-0.5">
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
