import { Button, Icon } from 'kaleido-ui'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { lightningBalanceSats } from '../../app/ia/liquidity'
import {
  CHANNELS_PATH,
  CREATE_NEW_CHANNEL_PATH,
  TRADE_NOSTR_P2P_PATH,
  WALLET_DASHBOARD_PATH,
} from '../../app/router/paths'
import { useAppSelector } from '../../app/store/hooks'
import { CloseChannelModal } from '../../components/CloseChannelModal'
import { CreateUTXOModal } from '../../components/CreateUTXOModal'
import { shorten } from '../../components/Layout/Modal/Withdraw/components/DetailRow'
import { RouteBadge } from '../../components/Wallet/RouteBadge'
import { MAX_CHANNEL_CAPACITY, MIN_CHANNEL_CAPACITY } from '../../constants'
import { formatAmountInput, parseAmountInput } from '../../helpers/amountInput'
import { toSats } from '../../helpers/btcUnits'
import { formatBitcoinAmount, satoshiToBTC } from '../../helpers/number'
import { bitcoinCoins } from '../../helpers/onchainFee'
import { useSettings } from '../../hooks/useSettings'
import { useUtxoErrorHandler } from '../../hooks/useUtxoErrorHandler'
import { type Channel, nodeApi } from '../../slices/nodeApi/nodeApi.slice'
import { logger } from '../../utils/logger'
import { getAllRgbAssets } from '../../utils/rgbUtils'
import {
  nodeWalletNetworkKey,
  useDesktopTestNetworks,
} from '../p2p-home/networks'
import { useTradingBalance } from '../trade/nostr-p2p/useTradingBalance'

import { maxMove, moveFee, moveProblem, usableAfterMove } from './moveMath'
import { useOpenLspChannel } from './useOpenLspChannel'

export const Component = () => {
  const { t } = useTranslation()
  const { bitcoinUnit } = useSettings()
  const network = useAppSelector((state) => state.nodeSettings.data.network)
  const [toLightning, setToLightning] = useState(true)
  const channels = nodeApi.useListChannelsQuery(undefined, {
    pollingInterval: 15_000,
    refetchOnMountOrArgChange: true,
  })
  const balance = nodeApi.useBtcBalanceQuery(undefined, {
    refetchOnMountOrArgChange: true,
  })

  const unit = bitcoinUnit === 'SAT' ? 'sats' : bitcoinUnit
  const btc = (sats: number) =>
    `${formatBitcoinAmount(sats, bitcoinUnit)} ${unit}`
  const lightningSats = channels.data
    ? lightningBalanceSats(channels.data.channels ?? [])
    : null
  const onchainSats = balance.data
    ? (balance.data.vanilla?.spendable ?? 0)
    : null

  const networkKey = nodeWalletNetworkKey(network)
  const testWallet = useDesktopTestNetworks(
    network === 'Mainnet' ? [] : undefined
  ).some((option) => option.key === networkKey)
  const separate = useTradingBalance(testWallet ? networkKey : '')

  const side = {
    btc,
    lightningSats,
    onFlip: () => setToLightning(!toLightning),
    onchainSats,
  }

  return (
    <div className="mx-auto w-full max-w-xl">
      <Button asChild className="mb-3 -ml-3" size="sm" variant="quiet">
        <Link to={WALLET_DASHBOARD_PATH}>
          <Icon name="arrow_back" size="sm" />
          {t('p2pShell.wallet')}
        </Link>
      </Button>
      <section className="flex flex-col gap-4 rounded-2xl bg-surface-card p-7">
        <p className="text-sm leading-relaxed text-content-secondary">
          {t('moveView.intro')}
        </p>
        {toLightning ? <ToLightning {...side} /> : <ToOnchain {...side} />}
        {toLightning && separate.state === 'ready' && separate.sats > 0 && (
          <p className="text-sm text-content-secondary">
            {t('moveView.separate', { amount: btc(separate.sats) })}{' '}
            <Link
              className="font-medium text-brand hover:underline"
              to={`${TRADE_NOSTR_P2P_PATH}?funds=1`}
            >
              {t('moveView.separateAction')}
            </Link>
          </p>
        )}
      </section>
    </div>
  )
}

interface SideProps {
  btc: (sats: number) => string
  lightningSats: number | null
  onchainSats: number | null
  onFlip: () => void
}

function FlipButton({ onFlip }: { onFlip: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="relative z-10 -my-5 flex justify-center">
      <button
        aria-label={t('moveView.flip')}
        className="grid size-11 place-items-center rounded-full bg-surface-high text-brand ring-4 ring-surface-card transition-transform hover:scale-105"
        onClick={onFlip}
        title={t('moveView.flip')}
        type="button"
      >
        <Icon name="swap_vert" size="sm" />
      </button>
    </div>
  )
}

const boxClass =
  'flex items-center justify-between gap-4 rounded-xl bg-surface-overlay px-5 py-4'

function ToLightning({ btc, lightningSats, onchainSats, onFlip }: SideProps) {
  const { t } = useTranslation()
  const { bitcoinUnit } = useSettings()
  const unit = bitcoinUnit === 'SAT' ? 'sats' : bitcoinUnit
  const [amount, setAmount] = useState('')
  const [state, setState] = useState<'idle' | 'opening' | 'done'>('idle')
  const [error, setError] = useState('')
  const busy = useRef(false)
  const { lsp, open: openLspChannel } = useOpenLspChannel()
  const { data: unspents } = nodeApi.useListUnspentsQuery()
  const { showUtxoModal, setShowUtxoModal, utxoModalProps, handleApiError } =
    useUtxoErrorHandler()

  const sats = toSats(parseFloat(amount) || 0, bitcoinUnit)
  const coins = bitcoinCoins(unspents?.unspents)
  const available = onchainSats ?? 0
  const max = maxMove(available, coins)
  const problem = moveProblem(sats, available, coins)
  const tooPoor = onchainSats !== null && max < MIN_CHANNEL_CAPACITY

  const open = async () => {
    // A second click must not open a second channel.
    if (busy.current || problem || !lsp) return
    busy.current = true
    setState('opening')
    setError('')
    try {
      await openLspChannel(lsp, sats)
      setState('done')
    } catch (err) {
      logger.error('Failed to move funds to Lightning:', err)
      setState('idle')
      if (
        !handleApiError(err, 'channel', sats, async () => {
          await openLspChannel(lsp, sats)
          setState('done')
        })
      )
        setError(
          (err as { data?: { error?: string } })?.data?.error ??
            t('moveView.failed')
        )
    } finally {
      busy.current = false
    }
  }

  if (state === 'done')
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <Icon className="text-status-success" name="check" size="lg" />
        <p className="text-lg font-bold text-content-primary" role="status">
          {t('moveView.startedTitle')}
        </p>
        <p className="max-w-sm text-sm text-content-secondary">
          {t('moveView.startedBody', {
            amount: `≈ ${btc(usableAfterMove(sats))}`,
          })}
        </p>
        <Button asChild className="mt-2" variant="surface">
          <Link to={CHANNELS_PATH}>{t('moveView.seeLightning')}</Link>
        </Button>
      </div>
    )

  return (
    <>
      <div className="flex flex-col gap-2.5">
        <div className={boxClass}>
          <div className="flex flex-col gap-2">
            <span className="text-sm text-content-secondary">
              {t('moveView.from')}
            </span>
            <RouteBadge route="onchain" />
          </div>
          <div className="min-w-0 flex-1 text-right">
            <label className="flex items-baseline justify-end gap-1.5">
              <span className="sr-only">
                {t('withdrawModal.form.amount.label')}
              </span>
              <input
                autoComplete="off"
                autoFocus
                className="w-full min-w-0 bg-transparent text-right text-2xl font-bold tabular-nums text-content-primary placeholder:text-content-tertiary focus:outline-none"
                inputMode="decimal"
                onChange={(event) =>
                  setAmount(
                    parseAmountInput(
                      event.target.value,
                      amount,
                      bitcoinUnit === 'SAT' ? 0 : 8
                    )
                  )
                }
                placeholder="0"
                type="text"
                value={formatAmountInput(amount)}
              />
              <span className="text-sm font-bold text-content-primary">
                {unit}
              </span>
            </label>
            <p className="mt-1 text-sm text-content-secondary">
              {onchainSats === null
                ? t('common.loading')
                : t('moveView.available', { amount: btc(onchainSats) })}
              {max >= MIN_CHANNEL_CAPACITY && (
                <button
                  className="ml-2 font-medium text-brand hover:underline"
                  onClick={() =>
                    setAmount(
                      bitcoinUnit === 'SAT' ? String(max) : satoshiToBTC(max)
                    )
                  }
                  type="button"
                >
                  {t('sendView.useMax')}
                </button>
              )}
            </p>
          </div>
        </div>
        <FlipButton onFlip={onFlip} />
        <div className={boxClass}>
          <div className="flex flex-col gap-2">
            <span className="text-sm text-content-secondary">
              {t('moveView.to')}
            </span>
            <RouteBadge route="lightning" />
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold tabular-nums text-content-primary">
              {sats > 0 ? `≈ ${btc(usableAfterMove(sats))}` : btc(0)}
            </p>
            <p className="mt-1 text-sm text-content-secondary">
              {lightningSats === null
                ? '—'
                : t('moveView.now', { amount: btc(lightningSats) })}
            </p>
          </div>
        </div>
      </div>

      <dl className="flex flex-col gap-2.5 px-1 text-sm">
        {lsp && (
          <Row label={t('moveView.provider')}>
            {lsp.host}{' '}
            <span
              className="font-mono text-xs text-content-secondary"
              title={lsp.pubkey}
            >
              {shorten(lsp.pubkey)}
            </span>
          </Row>
        )}
        <Row label={t('moveView.ready')}>{t('moveView.readyOpen')}</Row>
        <Row label={t('moveView.cost')}>
          {t('sendView.about', { amount: btc(moveFee(coins, sats)) })}
        </Row>
        <Row label={t('moveView.reserve')}>
          {t('sendView.about', {
            amount: btc(sats - usableAfterMove(sats)),
          })}
        </Row>
      </dl>

      {(tooPoor || (sats > 0 && problem)) && (
        <p className="text-sm text-status-warning" role="status">
          {tooPoor || problem === 'low'
            ? t('moveView.min', { amount: btc(MIN_CHANNEL_CAPACITY) })
            : problem === 'high'
              ? t('moveView.max', { amount: btc(MAX_CHANNEL_CAPACITY) })
              : t('moveView.notEnough')}
        </p>
      )}
      {(error || lsp === null) && (
        <p
          className="rounded-xl bg-status-danger-subtle px-4 py-3 text-sm text-content-primary"
          role="alert"
        >
          {error || t('moveView.lspDown')}{' '}
          {!error && (
            <Link
              className="font-medium text-brand hover:underline"
              to={CREATE_NEW_CHANNEL_PATH}
            >
              {t('ia.openChannelManual')}
            </Link>
          )}
        </p>
      )}

      <Button
        disabled={state === 'opening' || !!problem || !lsp}
        onClick={() => void open()}
        size="lg"
        type="button"
      >
        {t(state === 'opening' ? 'moveView.opening' : 'moveView.toLightning')}
      </Button>

      <CreateUTXOModal
        channelCapacity={utxoModalProps.channelCapacity}
        error={utxoModalProps.error}
        isOpen={showUtxoModal}
        onClose={() => setShowUtxoModal(false)}
        onSuccess={() => setShowUtxoModal(false)}
        operationType="channel"
        retryFunction={utxoModalProps.retryFunction}
      />
    </>
  )
}

function ToOnchain({ btc, lightningSats, onchainSats, onFlip }: SideProps) {
  const { t } = useTranslation()
  const { data, refetch } = nodeApi.useListChannelsQuery()
  const { data: assetList } = nodeApi.endpoints.listAssets.useQuery()
  const [picked, setPicked] = useState<string>()
  const [closing, setClosing] = useState<Channel | null>(null)
  const [closed, setClosed] = useState(false)
  const channels = (data?.channels ?? []).filter((channel) => channel.ready)
  const channel =
    channels.find((item) => item.channel_id === picked) ??
    (channels.length === 1 ? channels[0] : undefined)
  const own = (item: Channel) => item.local_balance_sat ?? 0

  if (closed)
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <Icon className="text-status-success" name="check" size="lg" />
        <p className="text-lg font-bold text-content-primary" role="status">
          {t('moveView.startedTitle')}
        </p>
        <p className="max-w-sm text-sm text-content-secondary">
          {t('moveView.closedBody')}
        </p>
        <Button asChild className="mt-2" variant="surface">
          <Link to={WALLET_DASHBOARD_PATH}>{t('p2pShell.wallet')}</Link>
        </Button>
      </div>
    )

  return (
    <>
      <div className="flex flex-col gap-2.5">
        <div className={boxClass}>
          <div className="flex flex-col gap-2">
            <span className="text-sm text-content-secondary">
              {t('moveView.from')}
            </span>
            <RouteBadge route="lightning" />
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold tabular-nums text-content-primary">
              {channel ? btc(own(channel)) : '—'}
            </p>
            <p className="mt-1 text-sm text-content-secondary">
              {lightningSats === null
                ? '—'
                : t('moveView.available', { amount: btc(lightningSats) })}
            </p>
          </div>
        </div>
        <FlipButton onFlip={onFlip} />
        <div className={boxClass}>
          <div className="flex flex-col gap-2">
            <span className="text-sm text-content-secondary">
              {t('moveView.to')}
            </span>
            <RouteBadge route="onchain" />
          </div>
          <p className="text-right text-sm text-content-secondary">
            {onchainSats === null
              ? '—'
              : t('moveView.now', { amount: btc(onchainSats) })}
          </p>
        </div>
      </div>

      <p className="text-sm text-content-secondary">
        {t(channels.length ? 'moveView.closeHint' : 'lightningView.noChannels')}
      </p>
      {channels.length > 0 && (
        <div
          aria-label={t('lightningView.channels')}
          className="flex flex-col gap-2"
          role="radiogroup"
        >
          {channels.map((item) => {
            const selected = item.channel_id === channel?.channel_id
            const asset = getAllRgbAssets(assetList).find(
              (known) => known.asset_id === item.asset_id
            )
            return (
              <button
                aria-checked={selected}
                className={`flex items-center justify-between gap-3 rounded-xl px-5 py-3.5 text-left text-sm transition-colors ${
                  selected
                    ? 'bg-primary/15 text-content-primary'
                    : 'bg-surface-overlay text-content-secondary hover:bg-surface-high'
                }`}
                key={item.channel_id}
                onClick={() => setPicked(item.channel_id)}
                role="radio"
                type="button"
              >
                <span className="min-w-0 truncate font-medium">
                  {item.asset_id
                    ? (asset?.ticker ??
                      t('withdrawModal.main.labels.unknownAsset'))
                    : 'Bitcoin'}{' '}
                  · {item.peer_alias || `${item.peer_pubkey?.slice(0, 10)}…`}
                </span>
                <span className="tabular-nums">{btc(own(item))}</span>
              </button>
            )
          })}
        </div>
      )}

      <dl className="flex flex-col gap-2.5 px-1 text-sm">
        <Row label={t('moveView.ready')}>{t('moveView.readyOpen')}</Row>
        <Row label={t('moveView.cost')}>{t('moveView.costClose')}</Row>
      </dl>

      <Button
        disabled={!channel}
        onClick={() => channel && setClosing(channel)}
        size="lg"
        type="button"
      >
        {t('moveView.toOnchain')}
      </Button>
      {closing && (
        <CloseChannelModal
          channelId={closing.channel_id ?? ''}
          isOpen
          onClose={() => setClosing(null)}
          onSuccess={() => {
            setClosed(true)
            void refetch()
          }}
          peerPubkey={closing.peer_pubkey ?? ''}
        />
      )}
    </>
  )
}

const Row = ({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) => (
  <div className="flex justify-between gap-4">
    <dt className="text-content-secondary">{label}</dt>
    <dd className="text-right text-content-primary">{children}</dd>
  </div>
)
