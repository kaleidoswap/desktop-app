import { openUrl } from '@tauri-apps/plugin-opener'
import { Button } from 'kaleido-ui'
import {
  Check,
  ChevronDown,
  Copy,
  Droplet,
  Loader,
  RefreshCw,
  Wallet,
  X,
  Zap,
  Link as ChainIcon,
  AlertTriangle,
} from 'lucide-react'
import { QRCodeCanvas } from 'qrcode.react'
import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'react-toastify'

import { useAppSelector } from '../../../../app/store/hooks'
import { useSettings } from '../../../../hooks/useSettings'
import btcLogo from '../../../../assets/bitcoin-logo.svg'
import { getWalletOverride } from '../../../../api/wallet-override'
import { useOptionalP2pSession } from '../../../../routes/trade/nostr-p2p/session'
import { marketApi } from '../../../../routes/trade/nostr-p2p/api'
import lightningLogo from '../../../../assets/lightning-logo.svg'
import rgbLogo from '../../../../assets/rgb-logo.svg'
import { CreateUTXOModal } from '../../../../components/CreateUTXOModal'
import { BTC_ASSET_ID } from '../../../../constants'
import {
  formatAssetAmountWithPrecision,
  parseAssetAmountWithPrecision,
  getAssetPrecision,
  getDisplayAsset,
} from '../../../../helpers/number'
import {
  formatAmountInput,
  parseAmountInput,
} from '../../../../helpers/amountInput'
import { formatAssetAmount } from '../../../../helpers/walletHistoryUtils'
import { SATS_PER_BTC, toMsat, toSats } from '../../../../helpers/btcUnits'
import { useUtxoErrorHandler } from '../../../../hooks/useUtxoErrorHandler'
import {
  getAllRgbAssets,
  onchainUsdtId,
  rgbIconTicker,
} from '../../../../utils/rgbUtils'
import {
  nodeApi,
  Network,
  Channel,
  AssignmentFungible,
} from '../../../../slices/nodeApi/nodeApi.slice'
import {
  canReceiveLightning,
  largestInboundSats,
} from '../../../../app/ia/liquidity'
import { logger } from '../../../../utils/logger'

import { AssetIcon, BitcoinIcon } from '../../../Wallet/AssetIcon'
import { RouteBadge } from '../../../Wallet/RouteBadge'
import { useCopyToClipboard } from '../../../../hooks/useCopyToClipboard'
import {
  AddressField,
  CopyTextButton,
  ReceivedPanel,
  WaitingIndicator,
} from './ReceiveParts'
import {
  useOnchainDepositWatcher,
  useRgbReceiveWatcher,
  type DetectedDeposit,
} from './useReceiveWatchers'

interface Props {
  assetId?: string
  onClose: () => void
  onPickAsset: VoidFunction
}

export const Step2 = ({ assetId, onClose, onPickAsset }: Props) => {
  const isBtc = assetId === BTC_ASSET_ID
  const p2pWallet = Boolean(getWalletOverride())
  const defaultPrivacy = !(p2pWallet && !assetId)

  // Network toggle only used for RGB assets
  const [network, setNetwork] = useState<'on-chain' | 'lightning'>('on-chain')

  // On-chain address (used for BTC on-chain and RGB on-chain)
  const [onchainAddress, setOnchainAddress] = useState<string>()
  // Lightning invoice (used for BTC lightning and RGB lightning)
  const [lnInvoiceStr, setLnInvoiceStr] = useState<string>()
  // Legacy "address" field for RGB flows (keeps existing behavior)
  const [address, setAddress] = useState<string>()

  const [loading, setLoading] = useState<boolean>(false)
  const [amount, setAmount] = useState<string>('')
  const [noColorableUtxos, setNoColorableUtxos] = useState<boolean>(false)
  const [maxDepositAmount, setMaxDepositAmount] = useState<number>(0)
  const [usePrivacy, setUsePrivacy] = useState(defaultPrivacy)
  // Set once the user picks a mode by hand: only the default may fall back.
  const privacyPicked = useRef(false)
  const [lessPrivate, setLessPrivate] = useState(false)
  const prevAmountRef = useRef<string>('')

  const {
    showUtxoModal,
    setShowUtxoModal,
    utxoModalProps,
    handleApiError,
    isUtxoError,
  } = useUtxoErrorHandler()
  const { t } = useTranslation()

  const { bitcoinUnit } = useSettings()
  const transportEndpoint = useAppSelector(
    (state) => state.nodeSettings.data.proxy_endpoint
  )
  const [addressQuery] = nodeApi.useLazyAddressQuery()
  const [lnInvoice] = nodeApi.useLnInvoiceMutation()
  const [rgbInvoice] = nodeApi.useRgbInvoiceMutation()
  const channelList = nodeApi.useListChannelsQuery(undefined, { skip: !isBtc })
  const channelsReady = !isBtc || channelList.isSuccess || channelList.isError
  const allowLightning =
    isBtc &&
    channelsReady &&
    canReceiveLightning(channelList.data?.channels ?? [])
  const enteredSats = isBtc
    ? toSats(parseFloat(amount.replace(/,/g, '')) || 0, bitcoinUnit)
    : 0
  // An invoice no channel can take would only fail for the payer.
  const amountFitsLightning =
    maxDepositAmount === 0 || enteredSats <= maxDepositAmount
  const payableInvoice = amountFitsLightning ? lnInvoiceStr : undefined

  // Build BIP21 URI for BTC (unified QR code)
  const bip21URI = useMemo(() => {
    if (!isBtc) return ''
    if (!onchainAddress && !payableInvoice) return ''

    const cleanAmount = amount.replace(/,/g, '')
    const numericAmount = parseFloat(cleanAmount)
    const hasAmount = !isNaN(numericAmount) && numericAmount > 0

    // Convert to BTC for BIP21
    let amountBTC = 0
    if (hasAmount) {
      amountBTC = toSats(numericAmount, bitcoinUnit) / SATS_PER_BTC
    }

    if (onchainAddress && payableInvoice) {
      const params = new URLSearchParams()
      if (hasAmount) params.set('amount', amountBTC.toFixed(8))
      params.set('lightning', payableInvoice)
      return `bitcoin:${onchainAddress}${params.toString() ? '?' + params.toString() : ''}`
    }
    if (onchainAddress) {
      if (hasAmount)
        return `bitcoin:${onchainAddress}?amount=${amountBTC.toFixed(8)}`
      return `bitcoin:${onchainAddress}`
    }
    if (payableInvoice) {
      return `lightning:${payableInvoice}`
    }
    return ''
  }, [isBtc, onchainAddress, payableInvoice, amount, bitcoinUnit])

  // Auto-generate BTC address + LN invoice on mount
  useEffect(() => {
    if (!isBtc || !channelsReady) return

    const generateBtcBoth = async () => {
      setLoading(true)
      try {
        const addrRes = await addressQuery()
        if (addrRes.data?.address) {
          setOnchainAddress(addrRes.data.address)
        }
        if (!allowLightning) {
          setLnInvoiceStr(undefined)
          return
        }
        const invoiceRes = await lnInvoice({})
        if (
          invoiceRes &&
          !('error' in invoiceRes) &&
          invoiceRes.data?.invoice
        ) {
          setLnInvoiceStr(invoiceRes.data.invoice)
        }
      } catch {
        toast.error(t('depositModal.step2.toasts.generateAddressError'))
      } finally {
        setLoading(false)
      }
    }

    if (!onchainAddress) {
      void generateBtcBoth()
    }
  }, [
    isBtc,
    channelsReady,
    allowLightning,
    addressQuery,
    lnInvoice,
    onchainAddress,
    t,
  ])

  // When BTC amount changes, regenerate LN invoice with new amount
  useEffect(() => {
    if (!isBtc || !allowLightning) return
    if (amount === prevAmountRef.current) return
    prevAmountRef.current = amount

    const cleanAmount = amount.replace(/,/g, '')
    const numericAmount = parseFloat(cleanAmount)
    const hasAmount = !isNaN(numericAmount) && numericAmount > 0

    const regenerateInvoice = async () => {
      try {
        const res = await lnInvoice(
          hasAmount
            ? {
                amt_msat: toMsat(numericAmount, bitcoinUnit),
              }
            : {}
        )
        if (res && !('error' in res) && res.data?.invoice) {
          setLnInvoiceStr(res.data.invoice)
        }
      } catch {
        // Keep old invoice if regeneration fails
      }
    }

    // Debounce amount changes
    const timer = setTimeout(regenerateInvoice, 500)
    return () => clearTimeout(timer)
  }, [allowLightning, isBtc, amount, bitcoinUnit, lnInvoice])

  // Poll invoice status for Lightning payments (BTC unified + RGB lightning)
  const activeInvoice = isBtc ? lnInvoiceStr : address
  const [lnReceived, setLnReceived] = useState(false)
  const { data: invoiceStatus } = nodeApi.useInvoiceStatusQuery(
    { invoice: activeInvoice as string },
    {
      pollingInterval: 1000,
      skip:
        lnReceived ||
        !activeInvoice?.startsWith('ln') ||
        (!isBtc && network !== 'lightning'),
    }
  )

  // --- RGB-specific: auto-generate on-chain address for BTC (legacy path removed, handled above) ---
  useEffect(() => {
    const generateBtcAddress = async () => {
      if (
        !isBtc &&
        assetId === BTC_ASSET_ID &&
        network === 'on-chain' &&
        !address
      ) {
        setLoading(true)
        try {
          const res = await addressQuery()
          setAddress(res.data?.address)
        } catch (error) {
          toast.error(t('depositModal.step2.toasts.generateAddressError'))
        } finally {
          setLoading(false)
        }
      }
    }
    generateBtcAddress()
  }, [isBtc, assetId, network, address, addressQuery])

  // Fetch channels data to calculate HTLC limits
  const { data: channelsData } = nodeApi.useListChannelsQuery(undefined, {
    pollingInterval: 10_000,
    refetchOnFocus: false,
    refetchOnMountOrArgChange: true,
  })

  const channels = useMemo(() => channelsData?.channels || [], [channelsData])

  // Calculate max deposit amount based on HTLC limits for BTC or asset_remote_amount for RGB assets
  const calculateMaxDepositAmount = useCallback(
    (asset: string): number => {
      if (asset === 'BTC') {
        return largestInboundSats(channels)
      } else {
        const assetChannels = channels.filter(
          (c: Channel) => c.asset_id === asset && c.is_usable
        )

        if (assetChannels.length === 0) {
          return 0
        }

        const assetRemoteAmounts = assetChannels
          .map((c: Channel) => c.asset_remote_amount)
          .filter((v): v is number => v != null)

        return Math.max(...assetRemoteAmounts)
      }
    },
    [channels]
  )

  // Update max amounts when network or asset changes
  useEffect(() => {
    if (isBtc) {
      // For BTC unified view, always calculate max (used for LN invoice amount validation)
      const maxAmount = calculateMaxDepositAmount('BTC')
      setMaxDepositAmount(maxAmount)
    } else if (network === 'lightning' && assetId) {
      const maxAmount = calculateMaxDepositAmount(assetId)
      setMaxDepositAmount(maxAmount)
    } else {
      setMaxDepositAmount(0)
    }
  }, [isBtc, network, assetId, calculateMaxDepositAmount])

  // Reset address when switching networks (RGB only)
  useEffect(() => {
    if (!isBtc) {
      setAddress(undefined)
      setAmount('')
      setNoColorableUtxos(false)
      setUsePrivacy(defaultPrivacy)
      privacyPicked.current = false
      setLessPrivate(false)
    }
  }, [network, isBtc, defaultPrivacy])

  // Reset address when switching privacy mode
  useEffect(() => {
    if (network === 'on-chain' && assetId !== BTC_ASSET_ID) {
      setAddress(undefined)
      setNoColorableUtxos(false)
    }
  }, [usePrivacy])

  // Reset RGB address when amount changes
  useEffect(() => {
    if (isBtc) return
    if (address && amount !== prevAmountRef.current) {
      if (network === 'lightning') {
        setAddress(undefined)
      } else if (
        network === 'on-chain' &&
        assetId &&
        assetId !== BTC_ASSET_ID
      ) {
        setAddress(undefined)
      }
    }
    if (!isBtc) {
      prevAmountRef.current = amount
    }
  }, [amount, address, network, assetId, isBtc])

  const [recipientId, setRecipientId] = useState<string>()

  const { data: assetList } = nodeApi.endpoints.listAssets.useQuery()
  const amountAsset = assetId ?? ''
  const allRgbAssets = useMemo(() => getAllRgbAssets(assetList), [assetList])
  const selectedRgbAsset = allRgbAssets.find((a) => a.asset_id === assetId)
  const assetTicker = isBtc ? 'BTC' : (selectedRgbAsset?.ticker ?? '')

  const { data: networkInfo } = nodeApi.useNetworkInfoQuery()
  const session = useOptionalP2pSession()
  const nodeNetwork = useAppSelector((state) => state.nodeSettings.data.network)
  const rgbNetwork = session ? session.config?.key : nodeNetwork

  // Format amount helper
  const formatAmount = useCallback(
    (amount: number, asset: string) => {
      return formatAssetAmountWithPrecision(
        amount,
        asset,
        bitcoinUnit,
        allRgbAssets
      )
    },
    [bitcoinUnit, allRgbAssets]
  )

  // Parse amount helper
  const parseAmount = useCallback(
    (amount: string, asset: string) => {
      return parseAssetAmountWithPrecision(
        amount,
        asset,
        bitcoinUnit,
        allRgbAssets
      )
    },
    [bitcoinUnit, allRgbAssets]
  )

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setAmount(
      parseAmountInput(
        e.target.value,
        amount,
        getAssetPrecision(amountAsset, bitcoinUnit, allRgbAssets)
      )
    )

  const generateRgbInvoice = async (amountValue?: string) => {
    try {
      let assignment: AssignmentFungible | undefined = undefined

      if (amountValue && amountValue.trim() !== '') {
        const cleanAmount = amountValue.replace(/,/g, '')
        const numericAmount = parseFloat(cleanAmount)

        if (!isNaN(numericAmount) && numericAmount > 0) {
          const rawAmount = parseAmount(cleanAmount, amountAsset)
          assignment = {
            type: 'Fungible',
            value: rawAmount,
          }
        }
      }

      const requestBody: any = assetId
        ? { asset_id: assetId, witness: !usePrivacy }
        : { witness: !usePrivacy }

      if (assignment) {
        requestBody.assignment = assignment
      }

      if (transportEndpoint) {
        requestBody.transport_endpoints = [transportEndpoint]
      }

      const res = await rgbInvoice(requestBody)
      setNoColorableUtxos(false)

      if ('error' in res && res.error) {
        const err = res.error as any
        const errorMessage =
          err.data && err.data.error ? err.data.error : 'Unknown error'

        // The other mode needs nothing prepared, so receiving never stops here.
        if (usePrivacy && !privacyPicked.current && isUtxoError(res.error)) {
          setUsePrivacy(false)
          setLessPrivate(true)
          return
        }

        const wasHandled = handleApiError(res.error, 'issuance', 0, () =>
          generateRgbInvoice(amountValue)
        )

        if (!wasHandled) {
          if (errorMessage.includes('No uncolored UTXOs are available')) {
            setNoColorableUtxos(true)
          } else {
            toast.error(
              t('depositModal.step2.toasts.rgbInvoiceError', {
                error: errorMessage,
              })
            )
          }
        }
        return
      }

      if (res.data) {
        setAddress(res.data.invoice)
        setRecipientId(res.data.recipient_id)
      } else {
        logger.error('RGB invoice response missing data:', res)
        toast.error(t('depositModal.step2.toasts.rgbInvoiceInvalid'))
      }
    } catch (error) {
      logger.error('Error generating RGB invoice:', error)
      toast.error(t('depositModal.step2.toasts.rgbInvoiceUnknown'))
    }
  }

  // Generate address for RGB flows only (BTC is auto-generated)
  const generateAddress = async () => {
    setLoading(true)
    try {
      if (network === 'lightning') {
        const hasAmount = amount && parseFloat(amount.replace(/,/g, '')) > 0

        let res
        if (hasAmount) {
          const cleanAmount = amount.replace(/,/g, '')
          const numericAmount = parseFloat(cleanAmount)

          res = await lnInvoice(
            assetId === BTC_ASSET_ID
              ? {
                  amt_msat: toMsat(numericAmount, bitcoinUnit),
                }
              : {
                  asset_amount: parseAmount(cleanAmount, amountAsset),
                  asset_id: assetId,
                }
          )
        } else {
          res = await lnInvoice(
            assetId === BTC_ASSET_ID
              ? {}
              : {
                  asset_id: assetId,
                }
          )
        }

        if ('error' in res) {
          toast.error(t('depositModal.step2.toasts.lnInvoiceError'))
        } else {
          setAddress(res.data?.invoice)
        }
      } else if (!assetId || assetId !== BTC_ASSET_ID) {
        await generateRgbInvoice(amount)
      } else {
        const res = await addressQuery()
        setAddress(res.data?.address)
      }
    } catch (error) {
      toast.error(t('depositModal.step2.toasts.generateAddressError'))
    } finally {
      setLoading(false)
    }
  }

  // Regenerate both for BTC unified view
  const handleRegenerateBtc = async () => {
    setLoading(true)
    try {
      const cleanAmount = amount.replace(/,/g, '')
      const numericAmount = parseFloat(cleanAmount)
      const hasAmount = !isNaN(numericAmount) && numericAmount > 0

      const [addrRes, invoiceRes] = await Promise.all([
        addressQuery(),
        allowLightning
          ? lnInvoice(
              hasAmount ? { amt_msat: toMsat(numericAmount, bitcoinUnit) } : {}
            )
          : undefined,
      ])

      if (addrRes.data?.address) {
        setOnchainAddress(addrRes.data.address)
      }
      if (invoiceRes && !('error' in invoiceRes) && invoiceRes.data?.invoice) {
        setLnInvoiceStr(invoiceRes.data.invoice)
      }
    } catch {
      toast.error(t('depositModal.step2.toasts.generateAddressError'))
    } finally {
      setLoading(false)
    }
  }

  // RGB: (re)generate the invoice whenever it was cleared by a network,
  // privacy or amount change. Debounced so typing an amount doesn't spam.
  useEffect(() => {
    if (isBtc || address || noColorableUtxos) return
    if (network === 'lightning' && !assetId) return
    const timer = setTimeout(generateAddress, 600)
    return () => clearTimeout(timer)
  }, [isBtc, address, network, amount, usePrivacy, noColorableUtxos])

  // --- Payment detection ---------------------------------------------------
  const btcDeposit = useOnchainDepositWatcher(
    isBtc && !!onchainAddress && !lnReceived
  )
  const [balanceDeposit, setBalanceDeposit] = useState<DetectedDeposit>()
  useEffect(() => {
    if (!p2pWallet || !isBtc || !onchainAddress || btcDeposit) return
    let base: number | null = null
    let cancelled = false
    const look = async () => {
      try {
        const wallet = await marketApi.balance()
        if (cancelled) return
        const total =
          (wallet.btc_settled_sat ?? wallet.btc_spendable_sat) +
          (wallet.btc_pending_sat ?? 0)
        if (base === null) {
          base = total
          return
        }
        if (total <= base) return
        const pending = wallet.btc_pending_sat ?? 0
        setBalanceDeposit({
          amount: total - base,
          confirmations: pending > 0 ? 0 : 1,
          confirmed: pending === 0,
        })
      } catch {
        // The transaction list is checked on its own interval.
      }
    }
    void look()
    const id = setInterval(() => void look(), 8_000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [p2pWallet, isBtc, onchainAddress, btcDeposit])
  const seenBtc = btcDeposit ?? balanceDeposit
  const rgbDeposit = useRgbReceiveWatcher(
    assetId,
    recipientId,
    !isBtc && network === 'on-chain' && !!address,
    allRgbAssets
  )

  useEffect(() => {
    if (invoiceStatus?.status === 'Succeeded') {
      setLnReceived(true)
    } else if (
      invoiceStatus?.status === 'Failed' ||
      invoiceStatus?.status === 'Expired'
    ) {
      toast.error(
        t('depositModal.step2.toasts.lightningFailed', {
          status: invoiceStatus?.status,
        }),
        {
          autoClose: 5000,
        }
      )
    }
  }, [invoiceStatus])

  const unitLabel = bitcoinUnit === 'SAT' ? 'sats' : bitcoinUnit
  const displayTicker = isBtc ? unitLabel : assetTicker
  const enteredAmount = parseFloat(amount.replace(/,/g, '')) > 0 ? amount : ''

  const received = lnReceived
    ? {
        amountLabel: enteredAmount
          ? `${formatAmountInput(enteredAmount)} ${displayTicker}`
          : undefined,
        confirmed: true,
        txid: undefined,
      }
    : (() => {
        const detected = isBtc ? seenBtc : rgbDeposit
        if (!detected) return undefined
        return {
          amountLabel:
            detected.amount != null && (isBtc || rgbDeposit?.asset)
              ? `${formatAssetAmount(
                  detected.amount,
                  isBtc,
                  bitcoinUnit,
                  rgbDeposit?.asset?.precision ?? 0
                )} ${isBtc ? unitLabel : rgbDeposit?.asset?.ticker}`
              : undefined,
          confirmed: detected.confirmed,
          txid: detected.txid,
        }
      })()

  const networkKey = String(networkInfo?.network ?? '').toLowerCase()
  const isMainnet = networkKey === Network.Mainnet
  const rgbFaucetInvoice =
    p2pWallet &&
    network === 'on-chain' &&
    networkKey === Network.SignetCustom &&
    (!assetId || assetId === onchainUsdtId('SignetCustom'))
      ? address
      : undefined
  const faucetKey =
    networkKey === Network.SignetCustom
      ? 'signet'
      : networkKey === Network.Regtest
        ? 'regtest'
        : 'testnet'
  const faucetLink =
    faucetKey === 'regtest'
      ? 'https://t.me/rgb_lightning_bot'
      : networkKey === Network.SignetCustom
        ? 'https://faucet.mutinynet.com/'
        : networkKey === Network.Signet
          ? 'https://signetfaucet.com'
          : undefined

  const waitingLabel = isBtc
    ? t('depositModal.step2.status.waitingAny', 'Waiting for payment')
    : network === 'lightning'
      ? t('depositModal.step2.status.waitingLightning', 'Waiting for payment')
      : t('depositModal.step2.status.waitingOnchain', 'Waiting for transfer')

  const payload = isBtc ? bip21URI : (address ?? '')
  const lightningPayload = isBtc
    ? payableInvoice
    : network === 'lightning'
      ? address
      : undefined
  const { copied, copy } = useCopyToClipboard(1500)
  const [showAmount, setShowAmount] = useState(false)
  const amountTooHigh =
    !isBtc &&
    network === 'lightning' &&
    maxDepositAmount > 0 &&
    !!enteredAmount &&
    parseAmount(enteredAmount, amountAsset) > maxDepositAmount
  const noAssetChannel =
    !isBtc && network === 'lightning' && maxDepositAmount === 0
  const canSetAmount = isBtc || !!selectedRgbAsset
  const assetLabel = isBtc
    ? 'Bitcoin'
    : assetId
      ? assetTicker || t('depositModal.step2.titleGeneric')
      : t('receiveView.anyAsset')
  const qrTitle = isBtc
    ? payableInvoice
      ? t('receiveView.oneCode')
      : t('receiveView.onchainCode')
    : assetId
      ? t('receiveView.assetCode', { asset: assetLabel })
      : t('receiveView.anyAsset')
  const qrHint = isBtc
    ? payableInvoice
      ? t('receiveView.oneCodeHint')
      : t('receiveView.onchainCodeHint')
    : t(
        network === 'lightning'
          ? 'receiveView.assetLightningHint'
          : 'receiveView.assetOnchainHint'
      )

  const pickPrivacy = (on: boolean) => {
    privacyPicked.current = true
    setLessPrivate(false)
    setUsePrivacy(on)
  }

  const quietAction = (
    icon: ReactNode,
    label: string,
    onClick: () => void,
    title?: string
  ) => (
    <button
      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-content-secondary transition-colors hover:bg-surface-overlay hover:text-content-primary disabled:opacity-40"
      disabled={loading}
      onClick={onClick}
      title={title}
      type="button"
    >
      {icon}
      {label}
    </button>
  )
  const copyLink = (value: string, label: string) => (
    <CopyTextButton label={label} value={value} />
  )

  return (
    <div>
      <div className="mb-5 flex items-center gap-3">
        <h3 className="flex-1 text-xl font-bold text-content-primary">
          {t('ia.receive')}
        </h3>
        <button
          aria-label={t('common.close')}
          className="rounded-lg p-1.5 text-content-secondary transition-colors hover:bg-surface-high/60 hover:text-content-primary"
          onClick={onClose}
          type="button"
        >
          <X size={18} />
        </button>
      </div>

      {received ? (
        <ReceivedPanel
          amountLabel={received.amountLabel}
          confirmations={
            isBtc ? seenBtc?.confirmations : rgbDeposit?.confirmations
          }
          confirmed={received.confirmed}
          kind={isBtc ? 'btc' : 'rgb'}
          onDone={onClose}
          txid={received.txid}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <button
            aria-label={`${t('receiveView.chooseAsset')} · ${assetLabel}`}
            className="flex w-full items-center gap-3 rounded-xl bg-surface-overlay px-4 py-3.5 text-left transition-colors hover:bg-surface-high"
            onClick={onPickAsset}
            type="button"
          >
            {isBtc ? (
              <BitcoinIcon className="size-8 shrink-0" />
            ) : (
              <AssetIcon
                className="size-8 shrink-0 rounded-full object-contain"
                ticker={
                  selectedRgbAsset
                    ? rgbIconTicker(
                        selectedRgbAsset.asset_id,
                        selectedRgbAsset.ticker,
                        rgbNetwork
                      )
                    : ''
                }
              />
            )}
            <span className="min-w-0 flex-1 truncate font-semibold text-content-primary">
              {assetLabel}
            </span>
            <ChevronDown
              aria-hidden
              className="size-4 text-content-secondary"
            />
          </button>

          {/* An RGB asset needs a different invoice for each route. */}
          {!isBtc && !p2pWallet && (
            <div
              className="grid grid-cols-2 gap-1 rounded-xl bg-surface-overlay p-1"
              role="group"
            >
              {(['on-chain', 'lightning'] as const).map((type) => {
                const isDisabled = type === 'lightning' && !assetId
                const Icon = type === 'lightning' ? Zap : ChainIcon
                return (
                  <button
                    aria-pressed={network === type}
                    className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      network === type
                        ? 'bg-surface-high text-content-primary'
                        : 'text-content-secondary hover:text-content-primary'
                    }`}
                    disabled={isDisabled}
                    key={type}
                    onClick={() => setNetwork(type)}
                    title={
                      isDisabled
                        ? t('depositModal.step2.network.requiresAsset')
                        : undefined
                    }
                    type="button"
                  >
                    <Icon aria-hidden className="size-4" />
                    {t(type === 'lightning' ? 'ia.lightning' : 'ia.onchain')}
                  </button>
                )
              })}
            </div>
          )}

          {noColorableUtxos && (
            <div className="flex items-start gap-3 rounded-xl bg-status-warning-subtle p-4">
              <AlertTriangle
                aria-hidden
                className="mt-0.5 size-4 shrink-0 text-status-warning"
              />
              <div className="flex-1 text-sm">
                <p className="font-medium text-content-primary">
                  {t('depositModal.step2.noColorable.title')}
                </p>
                <p className="mt-1 text-content-secondary">
                  {t('depositModal.step2.noColorable.description')}
                </p>
                <button
                  className="mt-2 inline-flex items-center gap-1.5 font-medium text-brand hover:underline"
                  onClick={() => setShowUtxoModal(true)}
                  type="button"
                >
                  <Wallet aria-hidden className="size-4" />
                  {t('depositModal.step2.noColorable.cta')}
                </button>
              </div>
            </div>
          )}

          {noAssetChannel ? (
            <p className="flex items-start gap-3 rounded-xl bg-status-warning-subtle p-4 text-sm text-content-primary">
              <AlertTriangle
                aria-hidden
                className="mt-0.5 size-4 shrink-0 text-status-warning"
              />
              {t('depositModal.step2.amount.noChannels')}
            </p>
          ) : payload ? (
            <>
              <div className="mx-auto rounded-2xl bg-white p-4">
                <QRCodeCanvas
                  includeMargin={false}
                  level="M"
                  size={208}
                  value={payload}
                />
              </div>
              <div className="text-center">
                <p className="font-bold text-content-primary">{qrTitle}</p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-content-secondary">
                  {qrHint}
                </p>
                {lessPrivate && !isBtc && network !== 'lightning' && (
                  <p
                    className="mx-auto mt-3 max-w-sm rounded-xl bg-status-warning-subtle p-3 text-sm text-content-primary"
                    role="status"
                  >
                    {t('receiveView.lessPrivate')}{' '}
                    <button
                      className="font-medium text-brand hover:underline"
                      onClick={() => pickPrivacy(true)}
                      type="button"
                    >
                      {t('receiveView.usePrivate')}
                    </button>
                  </p>
                )}
              </div>
            </>
          ) : loading || isBtc || !noColorableUtxos ? (
            <div
              aria-label={t('common.loading')}
              className="flex justify-center py-20"
              role="status"
            >
              <Loader className="size-6 animate-spin text-primary" />
            </div>
          ) : (
            <Button onClick={generateAddress} type="button">
              <RefreshCw aria-hidden className="size-4" />
              {t('depositModal.step2.actions.generateAddressCta')}
            </Button>
          )}

          {showAmount && canSetAmount && (
            <div>
              <label className="flex items-center gap-2 rounded-xl bg-surface-overlay px-4 focus-within:outline-2 focus-within:outline-ring">
                <span className="sr-only">
                  {t('depositModal.step2.amount.optionalLabel')}
                </span>
                <input
                  autoFocus
                  className="min-w-0 flex-1 bg-transparent py-3 text-lg font-semibold tabular-nums text-content-primary placeholder:text-content-tertiary focus:outline-none"
                  inputMode="decimal"
                  onChange={handleAmountChange}
                  placeholder="0"
                  type="text"
                  value={formatAmountInput(amount)}
                />
                <span className="text-sm text-content-secondary">
                  {isBtc ? unitLabel : assetTicker}
                </span>
              </label>
              {(amountTooHigh || (isBtc && !amountFitsLightning)) && (
                <p className="mt-2 text-sm text-status-warning" role="status">
                  {isBtc
                    ? t('receiveView.overLightning', {
                        amount: `${formatAmount(maxDepositAmount, 'BTC')} ${unitLabel}`,
                      })
                    : t('depositModal.step2.amount.exceeds', {
                        amount: formatAmount(maxDepositAmount, amountAsset),
                        asset: getDisplayAsset(assetTicker, bitcoinUnit),
                      })}
                </p>
              )}
            </div>
          )}

          {!noAssetChannel && (
            <div
              className={`grid gap-2.5 ${canSetAmount ? 'grid-cols-2' : 'grid-cols-1'}`}
            >
              {canSetAmount && (
                <Button
                  onClick={() => {
                    if (showAmount) setAmount('')
                    setShowAmount(!showAmount)
                  }}
                  type="button"
                  variant="surface"
                >
                  {t(
                    showAmount
                      ? 'receiveView.removeAmount'
                      : 'receiveView.addAmount'
                  )}
                </Button>
              )}
              <Button
                disabled={!payload}
                onClick={() => copy(payload)}
                type="button"
              >
                {copied ? (
                  <Check aria-hidden className="size-4" />
                ) : (
                  <Copy aria-hidden className="size-4" />
                )}
                {copied
                  ? t('depositModal.step2.actions.copied', 'Copied')
                  : t('depositModal.step2.actions.copy')}
              </Button>
            </div>
          )}

          {isBtc && onchainAddress && (
            <ul className="flex flex-col gap-3 rounded-xl bg-surface-overlay p-4 text-sm">
              {!p2pWallet && (
                <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <RouteBadge route="lightning" />
                  <span className="flex-1 text-content-secondary">
                    {payableInvoice
                      ? t('receiveView.lightningLimit', {
                          amount: `${formatAmount(maxDepositAmount, 'BTC')} ${unitLabel}`,
                        })
                      : amountFitsLightning
                        ? t(
                            allowLightning
                              ? 'common.loading'
                              : 'receiveView.lightningNotYet'
                          )
                        : t('receiveView.lightningTooMuch')}
                  </span>
                  {payableInvoice &&
                    copyLink(payableInvoice, t('receiveView.copyInvoice'))}
                </li>
              )}
              <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <RouteBadge route="onchain" />
                <span className="flex-1 text-content-secondary">
                  {t('receiveView.onchainLimit')}
                </span>
                {copyLink(onchainAddress, t('receiveView.copyAddress'))}
              </li>
            </ul>
          )}

          <details className="group rounded-xl bg-surface-overlay/60 px-4 py-3 text-sm">
            <summary className="cursor-pointer list-none text-content-secondary hover:text-content-primary">
              <span className="flex items-center justify-between gap-2">
                {t('receiveView.details')}
                <ChevronDown
                  aria-hidden
                  className="size-4 transition-transform group-open:rotate-180"
                />
              </span>
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              {!isBtc && network === 'on-chain' && (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-content-primary">
                      {t('depositModal.step2.privacy.title')}
                    </p>
                    <p className="mt-0.5 text-xs text-content-secondary">
                      {usePrivacy
                        ? t('depositModal.step2.privacy.modePrivacy')
                        : t('depositModal.step2.privacy.modeWitness')}
                    </p>
                  </div>
                  <button
                    aria-checked={usePrivacy}
                    aria-label={t('depositModal.step2.privacy.title')}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${usePrivacy ? 'bg-primary' : 'bg-surface-high'}`}
                    onClick={() => pickPrivacy(!usePrivacy)}
                    role="switch"
                    type="button"
                  >
                    <span
                      className={`inline-block size-4 rounded-full bg-white transition-transform ${usePrivacy ? 'translate-x-6' : 'translate-x-1'}`}
                    />
                  </button>
                </div>
              )}
              {isBtc && onchainAddress && (
                <AddressField
                  icon={btcLogo}
                  label={t('depositModal.step2.labels.btcAddress')}
                  value={onchainAddress}
                />
              )}
              {!isBtc && address && network === 'on-chain' && (
                <AddressField
                  icon={rgbLogo}
                  label={t('depositModal.step2.labels.rgbInvoice')}
                  value={address}
                />
              )}
              {lightningPayload && (
                <AddressField
                  icon={lightningLogo}
                  label={t('depositModal.step2.labels.lnInvoice')}
                  value={lightningPayload}
                />
              )}
              {!isBtc && recipientId && network === 'on-chain' && (
                <AddressField
                  icon={rgbLogo}
                  label={t(
                    'depositModal.step2.labels.recipientId',
                    'Recipient ID'
                  )}
                  value={recipientId}
                />
              )}
              {payload &&
                quietAction(
                  <RefreshCw aria-hidden className="size-3.5" />,
                  t(
                    isBtc
                      ? 'depositModal.step2.actions.regenerate'
                      : 'depositModal.step2.actions.generateAddress'
                  ),
                  () => void (isBtc ? handleRegenerateBtc() : generateAddress())
                )}
            </div>
          </details>

          {payload && (
            <p className="flex justify-center">
              <WaitingIndicator label={waitingLabel} />
            </p>
          )}
          {!isMainnet && (rgbFaucetInvoice || (isBtc && faucetLink)) && (
            <div className="flex justify-center">
              {rgbFaucetInvoice &&
                quietAction(
                  <Droplet aria-hidden className="size-3.5" />,
                  t('depositModal.step2.networkInfo.usdtFaucet'),
                  () =>
                    void openUrl(
                      `https://faucet.mutinynet.kaleidoswap.com/?invoice=${encodeURIComponent(rgbFaucetInvoice)}`
                    )
                )}
              {isBtc &&
                faucetLink &&
                quietAction(
                  <Droplet aria-hidden className="size-3.5" />,
                  t(`depositModal.step2.networkInfo.button.${faucetKey}`),
                  () => void openUrl(faucetLink),
                  t(`depositModal.step2.networkInfo.description.${faucetKey}`)
                )}
            </div>
          )}
        </div>
      )}

      {/* UTXO Modal for handling UTXO-related errors */}
      <CreateUTXOModal
        error={utxoModalProps.error}
        isOpen={showUtxoModal}
        onClose={() => setShowUtxoModal(false)}
        onSuccess={() => setShowUtxoModal(false)}
        operationType="issuance"
        retryFunction={utxoModalProps.retryFunction}
      />
    </div>
  )
}
