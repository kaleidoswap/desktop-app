import { NostrParticipants } from '../NostrParticipants'
import { Button, DisclosureCard } from 'kaleido-ui'
import { Copy } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'react-toastify'

import { Modal } from '../../../../components/ui'
import {
  ANSWER_WINDOW_AWAY_SECS,
  ANSWER_WINDOW_SECS,
  availableSats,
  marketApi,
  type AssetFacts,
  type Balance,
  type Info,
  type Order,
  type Trade,
} from '../api'
import { nextMakers } from '../book'
import { combineSettlements, takerSettlement } from '../costs'
import { fundsBlock } from '../funds'
import { ago, fmtPrice, fmtSats, fmtUnits, short, tickerOf } from '../format'

import { useTr } from './hooks'
import { RegistryPanel } from './RegistryPanel'
import { failureKind, noAnswer, swapProgress, type Stage } from './progress'
import { CostBreakdown } from './CostBreakdown'
import { SwapGlyph } from './SwapGlyph'
import { SummaryRows, Steps, cx, type Step } from './ui'

interface Props {
  orders: Order[]
  /** Every order in this market, for the makers to try when one does not answer. */
  book?: Order[]
  /** Review another order instead (the user confirms its terms like any other). */
  onSwitch?: (order: Order) => void
  trades: Trade[]
  info: Info
  /** Spendable bitcoin. Missing means the reserve cannot be checked. */
  balance?: Balance
  onDeposit?: () => void
  onClose: () => void
  onChanged: () => void
  /** At least one maker was asked, so the offer is no longer up for review. */
  onStarted?: () => void
}

const order = ['requested', 'signing', 'confirming', 'settled'] as const
const reached = (stage: Stage, at: (typeof order)[number]) =>
  stage !== 'failed' && order.indexOf(stage) >= order.indexOf(at)

export function TakeSheet({
  orders,
  book = [],
  onSwitch,
  trades,
  info,
  balance,
  onDeposit,
  onClose,
  onChanged,
  onStarted,
}: Props) {
  const tr = useTr()
  const { t } = useTranslation()
  const [reviewedNpub] = useState(() =>
    info.nostr_profiles ? info.npub : undefined
  )
  // seconds; trades from earlier attempts at the same order do not count
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const started = startedAt !== null
  const [busy, setBusy] = useState(false)
  const [checked, setChecked] = useState(false)

  const first = orders[0]!
  const ticker = tickerOf(first)
  const buying = first.side === 'sell' // the taker does the opposite of the maker
  const ids = useMemo(() => new Set(orders.map((o) => o.order_id)), [orders])
  const mine = trades.filter(
    (t) =>
      ids.has(t.id) &&
      t.role === 'taker' &&
      startedAt !== null &&
      t.ts >= startedAt
  )
  const p = swapProgress(mine)

  // makers that did not answer, and the next ones to try in their place
  const silent = mine.filter((t) => t.status === 'failed' && noAnswer(t.error))
  const tried = new Set([...ids, ...silent.map((t) => t.id)])
  const silentOrder = orders.find((o) => o.order_id === silent[0]?.id)
  const next = silentOrder ? nextMakers(book, silentOrder, tried) : []

  const settlement = combineSettlements(orders.map(takerSettlement))
  const assetBase = orders.reduce((s, o) => s + o.amount, 0)
  const priceSats = orders.reduce((s, o) => s + o.price_sat, 0)
  const asset = `${fmtUnits(assetBase, first.precision)} ${ticker}`
  const gross =
    settlement?.receiveSat == null
      ? null
      : `${fmtSats(settlement.receiveSat)} sats`
  const priceText =
    settlement?.priceSat == null ? '–' : `${fmtSats(settlement.priceSat)} sats`

  const funds = fundsBlock(
    settlement?.reserveSat ?? null,
    balance ? availableSats(balance) : null
  )
  const held = balance?.assets.find((a) => a.asset_id === first.asset_id)
  const assetShort = !buying && (held?.spendable ?? 0) < assetBase
  const unverified = orders.some((o) => !o.verified)
  const imitation = orders.find((o) => o.impersonates)?.impersonates ?? null
  const away = orders.some((o) => o.away)
  const done = p.stage === 'settled'

  // asked of the registry when the sheet opens: this is the moment someone is about to trade it
  const [facts, setFacts] = useState<AssetFacts | null | undefined>(undefined)
  const assetId = first.asset_id
  useEffect(() => {
    let live = true
    marketApi
      .asset(assetId)
      .then((f) => live && setFacts(f))
      .catch(() => live && setFacts(null))
    return () => {
      live = false
    }
  }, [assetId])

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  const confirm = async () => {
    setBusy(true)
    const since = Math.floor(Date.now() / 1000) - 2
    // The stepper only counts trades at or after `startedAt`, and it is hidden
    // until that is set. Set it before take() so Requested and Signing can
    // show while the call is in flight: the trade is polled every 1.5s, and an
    // empty list is itself the "requested" stage. POST /api/take is not what
    // advances the stepper.
    setStartedAt(since)
    const results = await Promise.allSettled(
      // a maker that is around answers fast: do not wait minutes for one that does not
      orders.map((o) =>
        marketApi.take(o, {
          ...(reviewedNpub ? { expectedNpub: reviewedNpub } : {}),
          answerWithinSecs: o.away
            ? ANSWER_WINDOW_AWAY_SECS
            : ANSWER_WINDOW_SECS,
        })
      )
    )
    const failed = results.find(
      (r): r is PromiseRejectedResult => r.status === 'rejected'
    )
    if (failed)
      toast.error(
        failed.reason instanceof Error
          ? failed.reason.message
          : String(failed.reason)
      )
    // A refusal before any trade exists is not a swap in progress.
    if (results.some((r) => r.status === 'fulfilled')) onStarted?.()
    else setStartedAt(null)
    setBusy(false)
    onChanged()
  }

  const copy = (text: string) =>
    void navigator.clipboard?.writeText(text).then(
      () => toast.success(tr('take.copied', 'Copied')),
      () => undefined
    )

  const steps: Step[] = [
    {
      description:
        p.stage === 'requested'
          ? tr('take.waitMaker', 'Waiting for the other side to answer')
          : p.stage === 'failed' && silent.length > 0
            ? tr('take.noAnswerStep', 'The other side did not answer')
            : tr('take.accepted', 'The other side accepted'),
      id: 'req',
      label: tr('take.s1', 'Order accepted'),
      status: reached(p.stage, 'signing')
        ? 'done'
        : p.stage === 'failed'
          ? 'failed'
          : 'active',
    },
    {
      description:
        p.stage === 'signing'
          ? tr('take.signing', 'Each side signs its part')
          : undefined,
      id: 'sign',
      label: tr('take.s2', 'Both sides sign'),
      status: reached(p.stage, 'confirming')
        ? 'done'
        : p.stage === 'signing'
          ? 'active'
          : p.stage === 'failed'
            ? 'failed'
            : 'pending',
    },
    {
      description: p.txids.length ? short(p.txids[0]!, 8) : undefined,
      id: 'bcast',
      label: tr('take.s3', 'Sent to Bitcoin'),
      status: reached(p.stage, 'confirming') ? 'done' : 'pending',
    },
    {
      description:
        p.stage === 'confirming'
          ? p.required > 0
            ? tr('take.conf', '{{have}} of {{need}} confirmations', {
                have: p.confirmations,
                need: p.required,
              })
            : tr('take.confNone', 'Waiting for the indexer')
          : undefined,
      id: 'conf',
      label: tr('take.s4', 'Confirming'),
      status:
        p.stage === 'settled'
          ? 'done'
          : p.stage === 'confirming'
            ? 'active'
            : 'pending',
    },
    {
      description: done ? tr('take.landed', 'Yours to spend') : undefined,
      id: 'done',
      label: buying
        ? tr('take.s5buy', 'In your wallet')
        : tr('take.s5sell', 'Sats in your wallet'),
      status: done ? 'done' : 'pending',
    },
  ]

  const rows = [
    {
      label:
        orders.length > 1
          ? tr('take.orders', 'Orders')
          : tr('take.counterparty', 'Counterparty'),
      value: orders.length > 1 ? String(orders.length) : first.maker,
    },
    // like a peer-to-peer exchange shows whether the other side is around: a maker that was seen
    // a moment ago answers fast, one that was not may take minutes
    {
      label: tr('take.makerStatus', 'Maker status'),
      tone: away ? ('warning' as const) : ('success' as const),
      value: away
        ? tr('take.makerAway', 'Away · last seen {{when}}', {
            when: ago(Math.min(...orders.map((o) => o.last_seen))),
          })
        : tr('take.makerOnline', 'Online · seen {{when}}', {
            when: ago(Math.min(...orders.map((o) => o.last_seen))),
          }),
    },
  ]

  const diagram = (
    <SwapGlyph
      confirmations={reached(p.stage, 'confirming') ? p.confirmations : null}
      counterparty={orders.length > 1 ? `${orders.length}×` : first.maker}
      fee={
        settlement?.platformFeeSat != null && settlement.networkFeeSat != null
          ? `${fmtSats(settlement.platformFeeSat + settlement.networkFeeSat)} sats`
          : tr('cost.unavailable', 'Unavailable')
      }
      phase={started ? p.stage : 'idle'}
      receive={buying ? asset : (gross ?? '–')}
      required={p.required || info.min_confirmations}
      send={buying ? priceText : asset}
    />
  )

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="md"
      title={
        started
          ? done
            ? tr('take.titleDone', 'Swap complete')
            : tr('take.titleRun', 'Swapping')
          : buying
            ? tr('take.titleBuy', 'Confirm purchase')
            : tr('take.titleSell', 'Confirm sale')
      }
    >
      <div className="flex min-h-[32rem] flex-col gap-5 p-5">
        <NostrParticipants
          makers={orders.map((order) => order.maker_npub ?? order.maker)}
          taker={info.npub}
        />
        {!started && (
          <>
            {settlement && (
              <CostBreakdown
                asset={asset}
                priceHint={`${fmtPrice(priceSats / (assetBase / 10 ** first.precision))} sats / ${ticker}`}
                settlement={settlement}
              />
            )}
            <SummaryRows rows={rows} />
            <RegistryPanel facts={facts} note={first.registry} />
            {imitation && (
              <p className="rounded-xl bg-status-danger-subtle p-3 text-caption text-content-primary">
                {tr(
                  'take.imitation',
                  'This asset uses the ticker of {{name}} but is a different asset. Check the asset ID before you go on.',
                  { name: imitation }
                )}
              </p>
            )}
            {unverified && (
              <div className="flex flex-col gap-2 rounded-xl bg-status-warning-subtle p-3 text-caption text-content-primary">
                <p className="font-medium">
                  {tr(
                    'take.unverifiedTitle',
                    'This asset is not on the verified list'
                  )}
                </p>
                <p className="text-content-secondary">
                  {tr(
                    'take.unverifiedBody',
                    'Anyone can issue an asset with any ticker. Its ID is its only identity.'
                  )}
                </p>
                <button
                  className="flex items-center gap-2 break-all rounded-lg bg-surface-inset px-2 py-1.5 text-left font-mono text-tiny text-content-secondary"
                  onClick={() => copy(first.asset_id)}
                  type="button"
                >
                  <span className="flex-1">{first.asset_id}</span>
                  <Copy aria-hidden size={12} />
                </button>
                <label className="flex items-center gap-2">
                  <input
                    checked={checked}
                    onChange={(e) => setChecked(e.target.checked)}
                    type="checkbox"
                  />
                  {tr('take.checked', 'I checked the asset ID')}
                </label>
              </div>
            )}
            {away && (
              <p className="rounded-xl bg-surface-inset p-3 text-caption text-content-secondary">
                {tr(
                  'take.away',
                  'The other side has not been seen for a while. Your request waits up to {{min}} minutes for an answer, and nothing is spent if it times out.',
                  { min: Math.round(info.taker_wait_secs / 60) }
                )}
              </p>
            )}
            <DisclosureCard
              title={tr('swap.howItWorks', 'How does a P2P swap work?')}
            >
              <p className="mb-3 text-caption text-content-secondary">
                {tr(
                  'take.atomic',
                  'One Bitcoin transaction carries both sides, so either both transfers happen or neither does. Nobody holds your funds in between, and the platform fee is paid inside the same transaction.'
                )}
              </p>
              {diagram}
            </DisclosureCard>
            {funds === 'short' && settlement?.reserveSat != null && (
              <div className="flex flex-col items-start gap-2 rounded-xl bg-status-warning-subtle p-3 text-caption text-content-primary">
                <p>
                  {t('p2pUx.insufficient', {
                    defaultValue:
                      'Not enough bitcoin. This sets aside {{need}} sats and you have {{have}} available.',
                    have: fmtSats(availableSats(balance)),
                    need: fmtSats(settlement.reserveSat),
                  })}
                </p>
                {onDeposit && (
                  <button
                    className="font-medium text-primary hover:underline"
                    onClick={onDeposit}
                    type="button"
                  >
                    {t('p2pUx.deposit', { defaultValue: 'Deposit' })}
                  </button>
                )}
              </div>
            )}
            {assetShort && balance && (
              <p className="rounded-xl bg-status-warning-subtle p-3 text-caption text-content-primary">
                {tr(
                  'take.assetShort',
                  'This sells {{need}} and you have {{have}} ready to use.',
                  {
                    have: `${fmtUnits(held?.spendable ?? 0, first.precision)} ${ticker}`,
                    need: asset,
                  }
                )}
                {(held?.total ?? 0) >= assetBase &&
                  ` ${tr('take.assetConfirming', 'The rest is still confirming. Try again in a moment.')}`}
              </p>
            )}
            {funds === 'unknown' && (
              <p className="rounded-xl bg-status-warning-subtle p-3 text-caption text-content-primary">
                {t('p2pUx.reserveUnknown', {
                  defaultValue:
                    'The amount to set aside is not known yet, so this stays disabled.',
                })}
              </p>
            )}
            <Button
              disabled={
                busy || (unverified && !checked) || funds !== 'ok' || assetShort
              }
              onClick={() => void confirm()}
              type="button"
            >
              {busy
                ? tr('take.starting', 'Starting…')
                : buying
                  ? tr('take.confirmBuy', 'Confirm purchase')
                  : tr('take.confirmSell', 'Confirm sale')}
            </Button>
          </>
        )}

        {started && (
          <>
            {diagram}
            <Steps steps={steps} />
            {p.failures.length > 0 && (
              <div className="flex flex-col gap-1 rounded-xl bg-status-danger-subtle p-3 text-caption text-content-primary">
                <p className="font-medium">
                  {p.stage === 'failed'
                    ? tr('take.allFailed', 'The swap did not complete.')
                    : tr(
                        'take.someFailed',
                        '{{n}} of {{total}} swaps could not start. The others carry on.',
                        { n: p.failures.length, total: mine.length }
                      )}
                </p>
                {[
                  ...new Set(
                    p.failures.map((f) =>
                      failureKind(f.error) === 'funds' ? 'funds' : f.error
                    )
                  ),
                ].map((e) => (
                  <p className="text-content-secondary" key={e}>
                    {noAnswer(e)
                      ? tr(
                          'take.noAnswer',
                          'The maker did not answer. Nothing was spent.'
                        )
                      : e === 'funds'
                        ? tr(
                            'take.noCoin',
                            'Each swap spends its own coin, and your other swap is still using the only one you have. Try again once it has settled, or split your bitcoin first.'
                          )
                        : e || tr('take.failed', 'The swap did not complete.')}
                  </p>
                ))}
                <p className="text-content-tertiary">
                  {tr(
                    'take.nothingSpent',
                    'Nothing was spent: the transaction is only sent once both sides have signed.'
                  )}
                </p>
              </div>
            )}
            {silentOrder && onSwitch && (
              <div className="flex flex-col gap-2 rounded-xl bg-surface-inset p-3">
                <p className="text-caption font-medium text-content-primary">
                  {next.length > 0
                    ? tr('take.tryNext', 'Try another maker')
                    : tr(
                        'take.noOthers',
                        'No other maker is offering this right now.'
                      )}
                </p>
                {next.map((o) => (
                  <button
                    className="flex items-center justify-between gap-3 rounded-lg bg-surface-raised px-3 py-2 text-left text-caption transition-colors hover:bg-surface-high"
                    key={o.order_id}
                    onClick={() => onSwitch(o)}
                    type="button"
                  >
                    <span className="flex items-center gap-2 text-content-primary">
                      <span
                        aria-hidden
                        className={cx(
                          'h-1.5 w-1.5 rounded-full',
                          o.away ? 'bg-content-tertiary' : 'bg-status-success'
                        )}
                      />
                      {fmtUnits(o.amount, o.precision)} {tickerOf(o)}
                    </span>
                    <span className="tabular-nums text-content-secondary">
                      {fmtPrice(o.unit_price)} sats ·{' '}
                      {o.away
                        ? tr('take.away2', 'away')
                        : tr('take.online', 'online')}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {p.txids.length > 0 && (
              <button
                className="flex items-center justify-center gap-2 text-caption text-content-secondary hover:text-content-primary"
                onClick={() => copy(p.txids.join('\n'))}
                type="button"
              >
                <Copy aria-hidden size={12} />{' '}
                {tr('take.copyTx', 'Copy transaction ID')}
              </button>
            )}
            <button
              className="rounded-xl bg-surface-raised py-3 text-body font-medium text-content-primary hover:bg-surface-high"
              onClick={onClose}
              type="button"
            >
              {done || p.stage === 'failed'
                ? tr('take.close', 'Close')
                : tr('take.background', 'Keep going in the background')}
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
