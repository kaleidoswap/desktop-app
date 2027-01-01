import { NostrParticipants } from '../NostrParticipants'
import { Button } from 'kaleido-ui'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Picker } from './Picker'
import { toast } from 'react-toastify'

import {
  availableSats,
  marketApi,
  type Balance,
  type Info,
  type Order,
  type Side,
} from '../api'
import { bookPosition, committedByOffers, planMarket, splitBook } from '../book'
import {
  combineSettlements,
  makerEstimate,
  quotedRgbOutput,
  takerSettlement,
} from '../costs'
import { fundsBlock } from '../funds'
import { fmtBtc, fmtPrice, fmtSats, fmtUnits, toBase } from '../format'

import { CostBreakdown } from './CostBreakdown'
import { Field } from './Field'
import { useTr } from './hooks'
import { Slider, cx } from './ui'

interface Asset {
  asset_id: string
  ticker: string
  precision: number
}

interface Props {
  asset: Asset
  info: Info
  balance: Balance | undefined
  /** Every order in this market, the user's own included. */
  orders: Order[]
  /** This wallet's own offers in every market. */
  ownOffers?: readonly Order[]
  onReview: (orders: Order[]) => void
  onPlaced: () => void
  /** Opens the dialog that moves funds between the node and the trading wallet. */
  onOpenFunds?: () => void
  initialAmount?: string
  initialSide?: Side
  initialMode?: Mode
  limitOnly?: boolean
}

const TTLS = [
  { key: '1h', label: '1 hour', secs: 3600 },
  { key: '6h', label: '6 hours', secs: 6 * 3600 },
  { key: '24h', label: '24 hours', secs: 24 * 3600 },
]
const SLIPPAGE = [0.005, 0.01, 0.02, 0.05]

type Mode = 'market' | 'limit'

export function TradeTicket({
  asset,
  info,
  balance,
  orders,
  ownOffers = [],
  onReview,
  onPlaced,
  onOpenFunds,
  initialAmount = '',
  initialSide = 'buy',
  initialMode = 'market',
  limitOnly = false,
}: Props) {
  const tr = useTr()
  const { t } = useTranslation()
  const [reviewedNpub] = useState(() =>
    info.nostr_profiles ? info.npub : undefined
  )
  const [side, setSide] = useState<Side>(initialSide)
  const [mode, setMode] = useState<Mode>(limitOnly ? 'limit' : initialMode)
  const [amount, setAmount] = useState(initialAmount)
  const [price, setPrice] = useState('')
  const [slippage, setSlippage] = useState(0.01)
  const [ttl, setTtl] = useState(TTLS[0]!.secs)
  const [busy, setBusy] = useState(false)

  const have = balance?.assets.find((a) => a.asset_id === asset.asset_id)
  const committed =
    mode === 'limit'
      ? committedByOffers(ownOffers, asset.asset_id)
      : { asset: 0, sats: 0 }
  const btc = Math.max(0, availableSats(balance) - committed.sats)
  const amountBase = toBase(amount, asset.precision)
  const { asks, bids } = useMemo(
    () => splitBook(orders.filter((o) => !o.mine)),
    [orders]
  )
  const plan = useMemo(
    () =>
      planMarket(orders, side, amountBase, slippage, {
        coins: balance?.btc_coins,
      }),
    [orders, side, amountBase, slippage, balance?.btc_coins]
  )

  const wider = SLIPPAGE.find((x) => x > slippage)
  const unitPrice = Number(price) || 0
  const total = Math.round(unitPrice * (amountBase / 10 ** asset.precision))
  const taken = combineSettlements(plan.picks.map(takerSettlement))
  const limitQuote =
    mode === 'limit' && total > 0
      ? makerEstimate({
          feeBps: info.fee_bps,
          minFeeSat: info.min_fee_sat,
          networkFeeSat: info.network_fee_sat,
          priceSat: total,
          rgbOutputSat: quotedRgbOutput(info.rgb_output_sat, orders),
          side,
        })
      : null
  const crossing =
    mode === 'limit' && unitPrice > 0
      ? side === 'buy'
        ? asks.find((o) => o.unit_price <= unitPrice)
        : bids.find((o) => o.unit_price >= unitPrice)
      : undefined

  const sideWord =
    side === 'buy' ? tr('ticket.buy', 'Buy') : tr('ticket.sell', 'Sell')
  const spendable = Math.max(0, (have?.spendable ?? 0) - committed.asset)
  const position =
    mode === 'limit' && unitPrice > 0
      ? bookPosition(orders, side, unitPrice)
      : null
  const takenFees =
    taken?.platformFeeSat == null || taken.networkFeeSat == null
      ? null
      : taken.platformFeeSat + taken.networkFeeSat
  const takenTotal =
    taken?.priceSat == null || takenFees === null
      ? null
      : side === 'buy'
        ? taken.priceSat + takenFees
        : taken.priceSat - takenFees
  const actionReserve =
    mode === 'market'
      ? plan.picks.length > 0
        ? (taken?.reserveSat ?? null)
        : null
      : (limitQuote?.settlement.reserveSat ?? null)
  const needsReserve =
    (mode === 'market' && plan.picks.length > 0) || limitQuote !== null
  const funds =
    needsReserve && balance
      ? fundsBlock(actionReserve, btc)
      : needsReserve
        ? 'unknown'
        : 'ok'

  let problem: string | null = null
  if (amountBase <= 0) problem = tr('ticket.enterAmount', 'Enter an amount.')
  else if (mode === 'limit' && total <= 0)
    problem = tr('ticket.enterPrice', 'Enter a price.')
  else if (mode === 'market' && plan.picks.length === 0) {
    const empty = (side === 'buy' ? asks : bids).length === 0
    problem = empty
      ? side === 'buy'
        ? tr(
            'ticket.noSellers',
            'Nobody is selling right now. Place a limit order to be first in line.'
          )
        : tr(
            'ticket.noBuyers',
            'Nobody is buying right now. Place a limit order to be first in line.'
          )
      : plan.nextFit
        ? tr(
            'ticket.smallestFits',
            'The best order is {{size}} {{ticker}}. Raise the amount to match it, or place a limit order.',
            {
              size: fmtUnits(plan.nextFit.amount, plan.nextFit.precision),
              ticker: asset.ticker,
            }
          )
        : tr(
            'ticket.outsideLimit',
            'Every order is further than your price limit. Allow more movement or place a limit order.'
          )
  } else if (
    side === 'sell' &&
    (mode === 'market' ? plan.baseAmount : amountBase) > spendable
  ) {
    problem = tr('ticket.haveAsset', 'You have {{n}} {{ticker}} available.', {
      n: fmtUnits(spendable, asset.precision),
      ticker: asset.ticker,
    })
  } else if (funds === 'unknown') {
    problem = t('p2pUx.reserveUnknown', {
      defaultValue:
        'The amount to set aside is not known yet, so this stays disabled.',
    })
  } else if (funds === 'short' && actionReserve !== null) {
    problem = t('p2pUx.insufficient', {
      defaultValue:
        'Not enough bitcoin. This sets aside {{need}} sats and you have {{have}} available.',
      have: fmtSats(btc),
      need: fmtSats(actionReserve),
    })
  }

  // the most the wallet can put into this order, in base units: what is held when selling, what
  // the bitcoin buys at the best price (or the typed one) when buying
  const refPrice = mode === 'limit' ? unitPrice : (asks[0]?.unit_price ?? 0)
  const maxBase =
    side === 'sell'
      ? spendable
      : refPrice > 0
        ? Math.floor((btc / refPrice) * 10 ** asset.precision)
        : 0
  const pctNow =
    maxBase > 0 ? Math.min(100, Math.round((amountBase / maxBase) * 100)) : 0

  const pct = (p: number) => {
    if (p <= 0 || maxBase <= 0) {
      setAmount('')
      return
    }
    const base = Math.floor((maxBase * p) / 100)
    setAmount(
      base > 0
        ? String(
            Number((base / 10 ** asset.precision).toFixed(asset.precision))
          )
        : ''
    )
  }

  const place = async () => {
    setBusy(true)
    try {
      await marketApi.placeOrder({
        ...(reviewedNpub ? { expected_npub: reviewedNpub } : {}),
        amount: amountBase,
        asset_id: asset.asset_id,
        price_sat: total,
        side,
        ttl_secs: ttl,
      })
      toast.success(
        side === 'buy'
          ? tr('ticket.placedBuy', 'Buy order placed')
          : tr('ticket.placedSell', 'Sell order placed')
      )
      setAmount('')
      onPlaced()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const settleNote =
    info.min_confirmations > 0
      ? tr('ticket.settles', 'Settles after {{n}} confirmations', {
          n: info.min_confirmations,
        })
      : tr('ticket.settlesNow', 'Settles as soon as the transaction is seen')

  return (
    <section
      aria-label={tr('ticket.title', 'Trade')}
      className="flex flex-col gap-4 rounded-2xl bg-surface-card/70 p-4"
    >
      <div
        className="grid grid-cols-2 gap-1 rounded-xl bg-surface-inset p-1"
        role="tablist"
      >
        {(['buy', 'sell'] as const).map((s) => (
          <button
            aria-selected={side === s}
            className={cx(
              'rounded-lg px-3 py-2 text-body font-medium transition-colors',
              side === s
                ? s === 'buy'
                  ? 'bg-status-success text-text-on-accent'
                  : 'bg-status-danger text-white'
                : 'text-content-secondary hover:text-content-primary'
            )}
            key={s}
            onClick={() => setSide(s)}
            role="tab"
            type="button"
          >
            {s === 'buy'
              ? tr('ticket.buyTab', 'Buy {{ticker}}', { ticker: asset.ticker })
              : tr('ticket.sellTab', 'Sell {{ticker}}', {
                  ticker: asset.ticker,
                })}
          </button>
        ))}
      </div>

      {!limitOnly && (
        <div className="flex gap-4 text-body" role="tablist">
          {(['market', 'limit'] as const).map((m) => (
            <button
              aria-selected={mode === m}
              className={cx(
                'border-b-2 pb-1 transition-colors',
                mode === m
                  ? 'border-primary text-content-primary'
                  : 'border-transparent text-content-tertiary hover:text-content-secondary'
              )}
              key={m}
              onClick={() => setMode(m)}
              role="tab"
              type="button"
            >
              {m === 'market'
                ? tr('ticket.market', 'Market')
                : tr('ticket.limit', 'Limit')}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between text-caption text-content-tertiary">
        <span>{tr('ticket.available', 'Available')}</span>
        <span className="flex items-center gap-2">
          <span className="tabular-nums text-content-secondary">
            {side === 'buy'
              ? `${fmtSats(btc)} sats`
              : `${fmtUnits(spendable, asset.precision)} ${asset.ticker}`}
          </span>
          {onOpenFunds && (side === 'buy' ? btc === 0 : spendable === 0) && (
            <button
              className="font-medium text-primary hover:underline"
              onClick={onOpenFunds}
              type="button"
            >
              {tr('ticket.deposit', 'Deposit')}
            </button>
          )}
        </span>
      </div>

      {(side === 'buy' ? committed.sats : committed.asset) > 0 && (
        <p className="-mt-2 text-caption text-content-secondary">
          {tr(
            'ticket.committed',
            '{{n}} is already set aside for your open offers.',
            {
              n:
                side === 'buy'
                  ? `${fmtSats(committed.sats)} sats`
                  : `${fmtUnits(committed.asset, asset.precision)} ${asset.ticker}`,
            }
          )}
        </p>
      )}

      {mode === 'limit' && (
        <Field
          hint={
            position
              ? position.position === 1
                ? tr('ticket.bestPrice', 'Best price in the book')
                : tr(
                    'ticket.position',
                    'Position {{n}} of {{total}} in the book',
                    { n: position.position, total: position.total }
                  )
              : undefined
          }
          id="p2p-price"
          label={tr('ticket.price', 'Price')}
          onChange={setPrice}
          suffix={tr('ticket.perUnit', 'sats / {{ticker}}', {
            ticker: asset.ticker,
          })}
          value={price}
        />
      )}
      <Field
        id="p2p-amount"
        label={tr('ticket.amount', 'Amount')}
        onChange={setAmount}
        suffix={asset.ticker}
        value={amount}
      />
      <Slider
        disabled={maxBase <= 0}
        label={tr('ticket.share', 'Share of what you can use')}
        marks={[0, 25, 50, 75, 100].map((v) => ({
          label: `${v}%`,
          value: v,
        }))}
        onChange={pct}
        readout={maxBase > 0 ? `${pctNow}%` : undefined}
        value={pctNow}
      />

      {mode === 'market' ? (
        <>
          <Slider
            label={tr('ticket.limitPrice', 'Worst price you accept')}
            marks={SLIPPAGE.map((v, i) => ({
              label: `${(v * 100).toFixed(v < 0.01 ? 1 : 0)}%`,
              value: i,
            }))}
            max={SLIPPAGE.length - 1}
            onChange={(i) => setSlippage(SLIPPAGE[i] ?? 0.01)}
            readout={tr('ticket.slipReadout', 'up to {{pct}}% worse', {
              pct: (slippage * 100).toFixed(slippage < 0.01 ? 1 : 0),
            })}
            value={Math.max(0, SLIPPAGE.indexOf(slippage))}
          />
          <div className="flex flex-col gap-2 rounded-xl bg-surface-inset p-3 text-caption">
            <div className="flex justify-between">
              <span className="text-content-secondary">
                {side === 'buy'
                  ? tr('ticket.youGet', 'You get')
                  : tr('ticket.youGive', 'You give')}
              </span>
              <span className="tabular-nums text-content-primary">
                {plan.picks.length
                  ? `${fmtUnits(plan.baseAmount, asset.precision)} ${asset.ticker}`
                  : '–'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-content-secondary">
                {tr('ticket.avgPrice', 'Average price')}
              </span>
              <span className="tabular-nums text-content-primary">
                {plan.picks.length ? fmtPrice(plan.avgPrice) : '–'}
              </span>
            </div>
            {plan.picks.length > 0 &&
              plan.shortBy > 0 &&
              plan.noCoinFor === 0 &&
              plan.tooManyFromMaker === 0 && (
                <p className="text-status-warning">
                  {tr(
                    'ticket.partial',
                    'Orders fill whole, so {{n}} of the {{ticker}} you asked for is not covered.',
                    {
                      n: fmtUnits(plan.shortBy, asset.precision),
                      ticker: asset.ticker,
                    }
                  )}
                </p>
              )}
            {amountBase > 0 && plan.beyondLimit > 0 && wider && (
              <button
                className="text-left text-primary hover:underline"
                onClick={() => setSlippage(wider)}
                type="button"
              >
                {tr(
                  'ticket.widen',
                  'Allow {{pct}}% to include {{n}} more order(s)',
                  { n: plan.beyondLimit, pct: (wider * 100).toFixed(0) }
                )}
              </button>
            )}
            {plan.noCoinFor > 0 && (
              <p className="text-status-warning">
                {tr(
                  'ticket.noCoin',
                  'Each swap spends a coin of its own and your wallet has {{n}} free. {{left}} more order(s) can follow once these settle.',
                  { left: plan.noCoinFor, n: balance?.btc_coins?.length ?? 0 }
                )}
              </p>
            )}
            {plan.noCoinFor > 0 && onOpenFunds && (
              <p className="text-content-tertiary">
                {tr(
                  'ticket.splitHint',
                  'To run more at once, move your bitcoin from the node in several parts.'
                )}{' '}
                <button
                  className="text-primary hover:underline"
                  onClick={onOpenFunds}
                  type="button"
                >
                  {tr('ticket.openFunds', 'Open Funds')}
                </button>
              </p>
            )}
            {plan.tooManyFromMaker > 0 && (
              <p className="text-content-tertiary">
                {tr(
                  'ticket.perMaker',
                  'A maker takes a few swaps from you at a time, so {{n}} more order(s) are left for next.',
                  { n: plan.tooManyFromMaker }
                )}
              </p>
            )}
            {taken && (
              <p className="flex items-baseline justify-between gap-3 border-t border-divider/15 pt-2 text-body font-bold text-content-primary">
                {side === 'buy'
                  ? tr('cost.totalPay', 'You pay in total')
                  : tr('cost.totalReceive', 'You receive after fees')}
                <span className="whitespace-nowrap tabular-nums">
                  {takenTotal === null ? '–' : `${fmtSats(takenTotal)} sats`}
                </span>
              </p>
            )}
            {taken && (
              <CostBreakdown
                asset={`${fmtUnits(plan.baseAmount, asset.precision)} ${asset.ticker}`}
                priceHint={
                  plan.picks.length
                    ? `${fmtPrice(plan.avgPrice)} sats`
                    : undefined
                }
                settlement={taken}
              />
            )}
            {plan.picks.length > 1 && (
              <p className="text-content-tertiary">
                {tr('ticket.orders', 'Takes {{n}} orders, each its own swap.', {
                  n: plan.picks.length,
                })}
              </p>
            )}
          </div>
        </>
      ) : (
        <>
          <Field
            hint={total > 0 ? `≈ ${fmtBtc(total)} BTC` : undefined}
            id="p2p-total"
            label={tr('ticket.total', 'Total')}
            placeholder="–"
            readOnly
            suffix="sats"
            value={total ? fmtSats(total) : ''}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-caption text-content-secondary">
              {tr('ticket.keepOpen', 'Keep open for')}
            </span>
            <Picker
              label={tr('ticket.keepOpen', 'Keep open for')}
              onChange={(v) => setTtl(Number(v))}
              options={TTLS.map((t) => ({
                title: tr(`ticket.ttl.${t.key}`, t.label),
                value: String(t.secs),
              }))}
              value={String(ttl)}
            />
          </div>
          {crossing && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-status-info-subtle p-3 text-caption text-content-primary">
              <span>
                {side === 'buy'
                  ? tr('ticket.sellerAt', 'A seller is already at {{p}}.', {
                      p: fmtPrice(crossing.unit_price),
                    })
                  : tr('ticket.buyerAt', 'A buyer is already at {{p}}.', {
                      p: fmtPrice(crossing.unit_price),
                    })}
              </span>
              <button
                className="shrink-0 rounded-lg bg-surface-raised px-3 py-1 font-medium text-content-primary hover:bg-surface-high"
                onClick={() => onReview([crossing])}
                type="button"
              >
                {tr('ticket.takeIt', 'Trade it now')}
              </button>
            </div>
          )}
        </>
      )}

      {(mode === 'limit' ? limitQuote : taken) && (
        <div className="flex flex-col gap-2 text-caption">
          <NostrParticipants
            makers={
              mode === 'limit'
                ? [info.npub]
                : plan.picks.map((order) => order.maker_npub ?? order.maker)
            }
            taker={mode === 'market' ? info.npub : undefined}
          />
          {limitQuote && (
            <CostBreakdown
              asset={`${amount || '0'} ${asset.ticker}`}
              estimates={limitQuote.estimates}
              priceHint={`${fmtPrice(unitPrice)} sats / ${asset.ticker}`}
              settlement={limitQuote.settlement}
            />
          )}
          <p className="text-content-secondary">
            {tr('ticket.onchain', 'Bitcoin on-chain')} · {settleNote}
          </p>
        </div>
      )}

      {problem && amount.trim() && (
        <div className="flex flex-col items-start gap-2 rounded-xl bg-status-warning-subtle p-3 text-caption text-content-primary">
          <p>{problem}</p>
          {funds === 'short' && onOpenFunds && (
            <button
              className="font-medium text-primary hover:underline"
              onClick={onOpenFunds}
              type="button"
            >
              {t('p2pUx.deposit', { defaultValue: 'Deposit' })}
            </button>
          )}
        </div>
      )}

      {mode === 'limit' && (
        <p className="text-caption text-content-secondary">
          {tr('offers.makeHint', 'Keep the app open while your offer is live.')}
        </p>
      )}
      <Button
        disabled={!!problem || busy || funds !== 'ok'}
        onClick={() =>
          mode === 'market' ? onReview(plan.picks) : void place()
        }
        type="button"
      >
        {busy
          ? tr('ticket.placing', 'Placing…')
          : mode === 'market'
            ? tr('ticket.review', 'Review {{side}}', {
                side: sideWord.toLowerCase(),
              })
            : tr('ticket.place', 'Place {{side}} order', {
                side: sideWord.toLowerCase(),
              })}
      </Button>
    </section>
  )
}
