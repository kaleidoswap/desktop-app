import { Button } from 'kaleido-ui'
import { X } from 'lucide-react'
import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'react-toastify'

import { useAppDispatch, useAppSelector } from '../../../../app/store/hooks'
import { getWalletOverride } from '../../../../api/wallet-override'
import { useSettings } from '../../../../hooks/useSettings'
import { useUtxoErrorHandler } from '../../../../hooks/useUtxoErrorHandler'
import { CreateUTXOModal } from '../../../../components/CreateUTXOModal'
import { BTC_ASSET_ID } from '../../../../constants'
import {
  parseAssetAmountWithPrecision,
  formatAssetAmountWithPrecision,
  getAssetPrecision,
  msatToSat,
  BTCtoSatoshi,
  satoshiToBTC,
} from '../../../../helpers/number'
import {
  nodeApi,
  NodeApiError as ApiError,
} from '../../../../slices/nodeApi/nodeApi.slice'
import type {
  DecodeLNInvoiceResponse as DecodeInvoiceResponse,
  DecodeRGBInvoiceResponse,
} from '@kaleidoswap/rln-sdk'
import { uiSliceActions } from '../../../../slices/ui/ui.slice'
import { findNewOutgoingTxid } from '../../../../helpers/sentTxid'
import { toMsat } from '../../../../helpers/btcUnits'

import { WithdrawForm, ConfirmationModal } from './components'
import { SentPanel, type SentSummary } from './components/SentPanel'
import { readPaymentInput } from './paymentInput'
import { buildSentSummary } from './sentSummary'
import {
  AddressType,
  FeeEstimations,
  FeeRateOption,
  Fields,
  PaymentStatus,
  HTLCStatus,
  ValidationMessage,
} from './types'
import { formatAssetAmount } from '../../../../helpers/walletHistoryUtils'
import {
  getAllRgbAssets,
  getAssignmentAmount,
} from '../../../../utils/rgbUtils'
import { resolveRgbPaymentErrorKey } from '../../../../utils/rgbPaymentErrors'
import { logger } from '../../../../utils/logger'
import {
  recipientFromInvoice,
  transferExpiration,
} from '../../../../helpers/rgbSend'

const isLightningAddress = (input: string): boolean => {
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/
  return emailRegex.test(input)
}

const DUST_LIMIT_SATS = 546

type AssetBalanceMode = 'spendable' | 'offchain_outbound'

export const WithdrawModalContent: React.FC<{
  initialAssetId?: string
  onClose: () => void
}> = ({ initialAssetId = BTC_ASSET_ID, onClose }) => {
  const dispatch = useAppDispatch()
  const { t } = useTranslation()
  const { bitcoinUnit } = useSettings()
  const transportEndpoint = useAppSelector(
    (state) => state.nodeSettings.data.proxy_endpoint
  )
  const walletNetwork = useAppSelector(
    (state) => state.nodeSettings.data.network
  )
  const [assetBalance, setAssetBalance] = useState(0)
  const [showAssetDropdown, setShowAssetDropdown] = useState(false)
  const [customFee, setCustomFee] = useState(1.0)
  const [feeEstimations, setFeeEstimations] = useState<FeeEstimations>({
    fast: 3,
    normal: 2,
    slow: 1,
  })
  const [decodedInvoice, setDecodedInvoice] =
    useState<DecodeInvoiceResponse | null>(null)
  const [decodedRgbInvoice, setDecodedRgbInvoice] =
    useState<DecodeRGBInvoiceResponse | null>(null)
  const [isDecodingInvoice, setIsDecodingInvoice] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)
  const [pendingData, setPendingData] = useState<Fields | null>(null)
  // The status poller runs in an effect closure; read the latest data here.
  const pendingRef = useRef<Fields | null>(null)
  pendingRef.current = pendingData ?? pendingRef.current
  const [sent, setSent] = useState<SentSummary | null>(null)
  const [isConfirming, setIsConfirming] = useState(false)
  const [addressType, setAddressType] = useState<AddressType>('unknown')
  const [validationMessage, setValidationMessage] =
    useState<ValidationMessage | null>(null)
  const [maxLightningCapacity, setMaxLightningCapacity] = useState(0)
  const [maxAssetCapacities, setMaxAssetCapacities] = useState<
    Record<string, number>
  >({})
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(null)
  const [paymentHash, setPaymentHash] = useState<string | null>(null)
  const [isPollingStatus, setIsPollingStatus] = useState(false)

  const { showUtxoModal, setShowUtxoModal, utxoModalProps, handleApiError } =
    useUtxoErrorHandler()

  const [sendBtc] = nodeApi.useSendBtcMutation()
  const [sendRgb] = nodeApi.useSendRgbMutation()
  const [sendPayment] = nodeApi.useSendPaymentMutation()
  const [listPayments] = nodeApi.useLazyListPaymentsQuery()
  const [estimateFee] = nodeApi.useLazyEstimateFeeQuery()
  const [decodeInvoice] = nodeApi.useLazyDecodeInvoiceQuery()
  const [decodeRgbInvoice] = nodeApi.useLazyDecodeRgbInvoiceQuery()

  const assetsQuery = nodeApi.endpoints.listAssets.useQuery()
  // This flow and its children look assets up in `data.nia`; expose every RGB
  // schema (NIA, CFA, UDA, IFA) there so tickers and precision resolve for
  // all of them, not only NIA.
  const assets = useMemo(
    () =>
      assetsQuery.data
        ? {
            ...assetsQuery,
            data: {
              ...assetsQuery.data,
              nia: getAllRgbAssets(assetsQuery.data),
            },
          }
        : assetsQuery,
    [assetsQuery]
  )
  const channelsQuery = nodeApi.endpoints.listChannels.useQuery(undefined, {
    pollingInterval: 3000,
  })

  const form = useForm<Fields>({
    defaultValues: {
      address: '',
      amount: 0,
      asset_id: initialAssetId,
      donation: false,
      fee_rate: 'normal',
      network: 'on-chain',
      witness_amount_sat: 1200, // Default witness amount (min: 512)
    },
  })

  const { watch, setValue } = form
  const network = watch('network')
  const assetId = watch('asset_id')
  const feeRate = watch('fee_rate')

  // Use useMemo to prevent recreating the array on every render
  const availableAssets = useMemo(
    () => [
      {
        label: bitcoinUnit === 'SAT' ? 'sats' : bitcoinUnit,
        value: BTC_ASSET_ID,
      },
      ...((assets.data?.nia || []).map((asset: any) => ({
        label: asset.ticker,
        value: asset.asset_id,
      })) ?? []),
    ],
    [bitcoinUnit, assets.data?.nia]
  )

  const feeRates: FeeRateOption[] = [
    {
      label: t('withdrawModal.form.fees.options.slow'),
      rate: feeEstimations.slow,
      value: 'slow',
    },
    {
      label: t('withdrawModal.form.fees.options.normal'),
      rate: feeEstimations.normal,
      value: 'normal',
    },
    {
      label: t('withdrawModal.form.fees.options.fast'),
      rate: feeEstimations.fast,
      value: 'fast',
    },
    {
      label: t('withdrawModal.form.fees.options.custom'),
      rate: customFee,
      value: 'custom',
    },
  ]

  // Memoized balance fetching functions
  // On-chain bitcoin, always in sats. Lightning payments do not depend on it.
  const fetchBtcBalance = useCallback(async (): Promise<number | null> => {
    try {
      const balance = await dispatch(
        nodeApi.endpoints.btcBalance.initiate(undefined, { forceRefetch: true })
      ).unwrap()
      const spendable = balance?.vanilla?.spendable || 0
      setAssetBalance(spendable)
      return spendable
    } catch (error) {
      logger.error('Error fetching BTC balance:', error)
      setAssetBalance(0)
      return null
    }
  }, [dispatch])

  const fetchAssetBalance = useCallback(
    async (
      assetId: string,
      mode: AssetBalanceMode = 'spendable'
    ): Promise<number> => {
      if (assetId === BTC_ASSET_ID) {
        await fetchBtcBalance()
        return 0
      }

      try {
        const balance = await dispatch(
          nodeApi.endpoints.assetBalance.initiate({ asset_id: assetId })
        ).unwrap()
        const selectedBalance =
          mode === 'offchain_outbound'
            ? balance.offchain_outbound || 0
            : balance.spendable || 0
        setAssetBalance(selectedBalance)

        // Check if balance is zero
        if (selectedBalance === 0) {
          const assetInfo = (assets.data?.nia || []).find(
            (a: any) => a.asset_id === assetId
          )
          const ticker =
            assetInfo?.ticker || t('withdrawModal.main.labels.assetFallback')
          setValidationMessage({
            message: t('withdrawModal.main.errors.zeroBalance', {
              asset: ticker,
            }),
            type: 'error',
          })
        }
        return selectedBalance
      } catch (error) {
        logger.error(`Error fetching asset balance for ${assetId}:`, error)
        setAssetBalance(0)
        // Check if asset exists in the list
        const assetExists = (assets.data?.nia || []).some(
          (asset: any) => asset.asset_id === assetId
        )
        if (!assetExists) {
          setValidationMessage({
            message: t('withdrawModal.main.errors.assetMissing'),
            type: 'error',
          })
        } else {
          setValidationMessage({
            message: t('withdrawModal.main.errors.fetchAssetBalance'),
            type: 'error',
          })
        }
        return 0
      }
    },
    [dispatch, fetchBtcBalance, assets.data?.nia, t]
  )

  const getAssetBalanceMode = useCallback(
    (targetAssetId: string): AssetBalanceMode => {
      if (
        addressType === 'lightning' &&
        decodedInvoice?.asset_id &&
        decodedInvoice.asset_id === targetAssetId
      ) {
        return 'offchain_outbound'
      }

      return 'spendable'
    },
    [addressType, decodedInvoice?.asset_id]
  )

  // Calculate max lightning outbound capacity for BTC and assets
  useEffect(() => {
    if (channelsQuery.data?.channels) {
      const readyChannels = channelsQuery.data.channels.filter(
        (channel: any) => channel.ready && channel.is_usable
      )

      if (readyChannels.length > 0) {
        // Max BTC HTLC capacity across all ready channels
        const maxOutboundCapacity = Math.max(
          ...readyChannels.map(
            (channel: any) => channel.next_outbound_htlc_limit_msat || 0
          )
        )
        setMaxLightningCapacity(maxOutboundCapacity)

        // Max local_asset_amount per asset across all ready channels
        const assetCapacities: Record<string, number> = {}
        readyChannels.forEach((channel: any) => {
          if (channel.asset_id && (channel.asset_local_amount || 0) > 0) {
            if (
              !assetCapacities[channel.asset_id] ||
              (channel.asset_local_amount || 0) >
                assetCapacities[channel.asset_id]
            ) {
              assetCapacities[channel.asset_id] =
                channel.asset_local_amount || 0
            }
          }
        })
        setMaxAssetCapacities(assetCapacities)
      } else {
        setMaxLightningCapacity(0)
        setMaxAssetCapacities({})
      }
    }
  }, [channelsQuery.data])

  // Create a separate, more targeted effect just for polling
  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    const POLLING_INTERVAL_MS = 3000 // Poll every 3 seconds
    const POLLING_TIMEOUT_MS = 60000 // 60 seconds timeout

    const stopPolling = () => {
      if (intervalId) {
        clearInterval(intervalId)
      }
      if (timeoutId) {
        clearTimeout(timeoutId)
      }
      intervalId = null
      timeoutId = null
    }

    const pollPaymentStatus = async () => {
      // Skip polling if payment hash is missing
      if (!paymentHash) {
        stopPolling()
        return
      }

      try {
        // Use listPayments to check payment status
        const paymentsResponse = await listPayments().unwrap()

        // Find the payment with the matching hash from the decoded invoice
        const payment = (paymentsResponse?.payments || []).find(
          (p: any) => p.payment_hash === paymentHash
        )

        if (payment) {
          // Use the status directly from the payment response
          const currentStatus = payment.status as HTLCStatus
          setPaymentStatus(currentStatus)

          if (currentStatus !== HTLCStatus.Pending) {
            logger.debug(`Payment status changed to: ${currentStatus}`)
            setIsPollingStatus(false) // This will clean up in the next render
            setIsConfirming(false)

            if (currentStatus === HTLCStatus.Succeeded) {
              logger.debug(`Payment status changed to: ${currentStatus}`)

              setIsPollingStatus(false)
              setIsConfirming(false)
              setShowConfirmation(false)
              setSent(describeSent('lightning', paymentHash))
              setPendingData(null)

              return // Exit early to prevent further status changes
            } else {
              // Failed
              setValidationMessage({
                message: t('withdrawModal.main.errors.paymentFailedGeneric'),
                type: 'error',
              })
            }
          }
        }
      } catch (error) {
        logger.error('Error polling payment status:', error)
      }
    }

    // Only start polling if we have the necessary conditions
    if (isPollingStatus && paymentHash) {
      // Initial check immediately
      pollPaymentStatus()

      // Set up polling interval
      intervalId = setInterval(pollPaymentStatus, POLLING_INTERVAL_MS)

      // Set up timeout
      timeoutId = setTimeout(() => {
        logger.debug('Payment polling timed out after 60 seconds')
        setIsPollingStatus(false) // This will clean up in the next render
        setIsConfirming(false)
        setPaymentStatus(HTLCStatus.Failed)
        setValidationMessage({
          message: t('withdrawModal.main.errors.paymentPendingTimeout'),
          type: 'error',
        })
        // Go back to the form instead of closing the modal
        setShowConfirmation(false)
      }, POLLING_TIMEOUT_MS)

      // Cleanup function when effect is cleaned up
      return () => {
        stopPolling()
      }
    }

    // No need for cleanup if we didn't start polling
    return undefined
  }, [paymentHash, isPollingStatus, dispatch, listPayments])

  // Reset and clean up polling state on unmount
  useEffect(() => {
    return () => {
      // Reset all payment statuses and polling state on unmount
      setPaymentHash(null)
      setIsPollingStatus(false)
      setPaymentStatus(null)
      setValidationMessage(null)
    }
  }, [])

  // Function to detect address type and update form accordingly
  const detectAddressType = useCallback(
    async (raw: string) => {
      const { sats, target: input } = readPaymentInput(raw, (amount) =>
        amount === undefined
          ? maxLightningCapacity > 0
          : amount * 1000 <= maxLightningCapacity
      )
      if (input !== raw) setValue('address', input)
      if (!input) {
        setAddressType('unknown')
        setDecodedInvoice(null)
        setDecodedRgbInvoice(null)
        setValidationMessage(null)
        setPaymentHash(null) // Clear payment hash when input is cleared
        return
      }

      setIsDecodingInvoice(true)
      setAddressType('unknown')
      setDecodedInvoice(null)
      setDecodedRgbInvoice(null)
      setValidationMessage(null)
      setPaymentHash(null) // Clear payment hash before decoding

      try {
        if (input.startsWith('ln')) {
          // Lightning invoice
          logger.debug('Decoding Lightning invoice:', input)
          const decoded = await decodeInvoice({ invoice: input }).unwrap()
          logger.debug('Decoded Lightning invoice:', decoded)

          setDecodedInvoice(decoded)
          setPaymentHash(decoded.payment_hash || null) // Store payment hash
          setAddressType('lightning')
          setValue('network', 'lightning')

          // Validate invoice amount against balance and capacity
          if (decoded.asset_id) {
            // Invoice specifies an RGB asset (asset_amount may be null for open-amount invoices)
            setValue('asset_id', decoded.asset_id) // Set asset_id for potential display/validation
            // Reset amount so the user enters it for open-amount asset invoices
            if (!decoded.asset_amount) {
              setValue('amount', '')
            }
            await fetchAssetBalance(decoded.asset_id, 'offchain_outbound')

            // Get max local asset amount for this asset from channels
            const maxAssetAmount = maxAssetCapacities[decoded.asset_id] || 0

            // Check asset amount against channel capacity (only when invoice fixes the amount)
            const invoiceAsset = getAllRgbAssets(assets.data).find(
              (a) => a.asset_id === decoded.asset_id
            )
            const inWholeUnits = (units: number) =>
              formatAssetAmount(
                units,
                false,
                bitcoinUnit,
                invoiceAsset?.precision ?? 0
              )
            if (decoded.asset_amount && decoded.asset_amount > maxAssetAmount) {
              setValidationMessage({
                message: t('withdrawModal.main.errors.invoiceAssetCapacity', {
                  asset: invoiceAsset?.ticker ?? '',
                  capacity: inWholeUnits(maxAssetAmount),
                  requested: inWholeUnits(decoded.asset_amount),
                }),
                type: 'error',
              })
            }

            // Also validate BTC amount if present (for the 3000 sat RGB fee)
            const amtMsat = decoded.amt_msat || 0
            if (amtMsat > 0) {
              if (amtMsat > maxLightningCapacity) {
                const invoiceAmountSats = amtMsat / 1000
                const maxCapacitySats = maxLightningCapacity / 1000
                setValidationMessage({
                  message: t('withdrawModal.main.errors.invoiceBtcCapacity', {
                    capacity: maxCapacitySats.toLocaleString(),
                    requested: invoiceAmountSats.toLocaleString(),
                  }),
                  type: 'error',
                })
              }
            }

            // Inform the user when they need to enter the asset amount themselves
            if (!decoded.asset_amount) {
              const assetInfo = (assets.data?.nia || []).find(
                (a: any) => a.asset_id === decoded.asset_id
              )
              const ticker =
                assetInfo?.ticker ||
                t('withdrawModal.main.labels.assetFallback')
              setValidationMessage({
                message: t('withdrawModal.main.info.assetAmountRequired', {
                  ticker,
                }),
                type: 'info',
              })
            }
          }
          // If this is a regular BTC invoice with an amount
          else if ((decoded.amt_msat || 0) > 0) {
            setValue('asset_id', BTC_ASSET_ID)
            const invoiceAmountSats = (decoded.amt_msat || 0) / 1000
            if ((decoded.amt_msat || 0) > maxLightningCapacity) {
              setValidationMessage({
                message: t('withdrawModal.main.errors.invoiceExceedsCapacity', {
                  amount: invoiceAmountSats.toLocaleString(),
                  capacity: Math.floor(
                    maxLightningCapacity / 1000
                  ).toLocaleString(),
                }),
                type: 'error',
              })
            }
          }
          // Zero-amount invoice
          else {
            setValue('asset_id', BTC_ASSET_ID)
            // Show info message that user needs to enter amount
            setValidationMessage({
              message: t('withdrawModal.main.info.zeroAmountInvoice'),
              type: 'info',
            })
          }
        } else if (input.startsWith('rgb')) {
          // RGB invoice
          logger.debug('Decoding RGB invoice:', input)
          try {
            const decodedRgb = await decodeRgbInvoice({
              invoice: input,
            }).unwrap()
            logger.debug('Decoded RGB invoice:', decodedRgb)

            setDecodedRgbInvoice(decodedRgb)
            setAddressType('rgb')
            setValue('network', 'on-chain')

            // If this is a witness recipient, set default witness_amount_sat if not already set
            if (decodedRgb.recipient_type === 'Witness') {
              const currentWitnessAmount = form.getValues('witness_amount_sat')
              if (!currentWitnessAmount || currentWitnessAmount < 512) {
                setValue('witness_amount_sat', 1200)
              }
            }

            if (decodedRgb.asset_id) {
              setValue('asset_id', decodedRgb.asset_id)
              const assetExists = (assets.data?.nia || []).some(
                (asset: any) => asset.asset_id === decodedRgb.asset_id
              )
              if (!assetExists && decodedRgb.asset_id !== BTC_ASSET_ID) {
                setValidationMessage({
                  message: t('withdrawModal.main.errors.rgbAssetMissing', {
                    asset: decodedRgb.asset_id.substring(0, 8),
                  }),
                  type: 'error',
                })
              } else {
                // Fetch balance and then validate amount if present
                await fetchAssetBalance(decodedRgb.asset_id)
                const assetInfo = (assets.data?.nia || []).find(
                  (a: any) => a.asset_id === decodedRgb.asset_id
                )
                const rgbBalance = assetInfo?.balance?.spendable || 0

                // Check if balance is zero
                if (rgbBalance === 0) {
                  const ticker =
                    assetInfo?.ticker ||
                    t('withdrawModal.main.labels.assetFallback')
                  setValidationMessage({
                    message: t('withdrawModal.main.errors.zeroBalance', {
                      asset: ticker,
                    }),
                    type: 'error',
                  })
                  return
                }

                const assignmentAmount = decodedRgb.assignment
                  ? getAssignmentAmount(decodedRgb.assignment)
                  : undefined
                if (assignmentAmount) {
                  const ticker =
                    assetInfo?.ticker ||
                    t('withdrawModal.main.labels.unknownAsset')

                  // Format the amount as a string for the form field
                  const formattedAmountStr = formatAssetAmountWithPrecision(
                    assignmentAmount,
                    decodedRgb.asset_id,
                    bitcoinUnit,
                    assets.data?.nia
                  )
                  const formattedBalanceStr = formatAssetAmountWithPrecision(
                    rgbBalance,
                    decodedRgb.asset_id,
                    bitcoinUnit,
                    assets.data?.nia
                  )

                  setValue(
                    'amount',
                    formatAssetAmountWithPrecision(
                      assignmentAmount,
                      decodedRgb.asset_id,
                      bitcoinUnit,
                      assets.data?.nia,
                      'en-US'
                    ).replace(/,/g, '')
                  )
                  if (assignmentAmount > rgbBalance) {
                    setValidationMessage({
                      message: t('sendView.notEnoughAsset', {
                        asset: ticker,
                        balance: formattedBalanceStr,
                        requested: formattedAmountStr,
                      }),
                      type: 'error',
                    })
                  }
                }
              }
            } else {
              const firstRgbAsset = availableAssets.find(
                (asset) => asset.value !== BTC_ASSET_ID
              )
              if (firstRgbAsset) {
                setValue('asset_id', firstRgbAsset.value)
                await fetchAssetBalance(firstRgbAsset.value)
              } else {
                setValidationMessage({
                  message: t('withdrawModal.main.warnings.noRgbAssets'),
                  type: 'warning',
                })
              }
            }
          } catch (error) {
            logger.error('Failed to decode RGB invoice:', error)
            setValidationMessage({
              message: t('withdrawModal.main.errors.decodeRgbFailed'),
              type: 'error',
            })
            setAddressType('invalid')
          }
        } else if (input.startsWith('bc') || input.startsWith('tb')) {
          // Bitcoin address
          setAddressType('bitcoin')
          setValue('network', 'on-chain')
          setValue('asset_id', BTC_ASSET_ID) // Force BTC asset for Bitcoin addresses

          if (sats) {
            setValue(
              'amount',
              bitcoinUnit === 'SAT' ? String(sats) : satoshiToBTC(sats)
            )
          }
          const spendable = await fetchBtcBalance()
          if (!spendable) {
            setValidationMessage({
              message: t(
                spendable === null
                  ? 'withdrawModal.main.errors.fetchBalance'
                  : 'withdrawModal.main.errors.zeroBalance',
                { asset: 'BTC' }
              ),
              type: 'error',
            })
          }
        } else if (isLightningAddress(input)) {
          setAddressType('invalid')
          setValidationMessage({
            message: t('sendView.lightningAddress'),
            type: 'error',
          })
        } else if (input) {
          // Invalid input
          setAddressType('invalid')
          setValidationMessage({
            message: t('withdrawModal.main.errors.invalidFormat'),
            type: 'error',
          })
        }
      } catch (error) {
        logger.error('Failed to decode input', error)
        setAddressType('invalid')
        setValidationMessage({
          message: t('withdrawModal.main.errors.decodeInputFailed'),
          type: 'error',
        })
      } finally {
        setIsDecodingInvoice(false)
      }
    },
    [
      decodeInvoice,
      decodeRgbInvoice,
      setValue,
      assets.data?.nia,
      fetchAssetBalance,
      fetchBtcBalance,
      maxLightningCapacity,
      maxAssetCapacities,
      availableAssets,
      bitcoinUnit,
      t,
    ]
  )

  const handlePasteFromClipboard = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText()
      setValue('address', text)
      await detectAddressType(text)
    } catch (error) {
      logger.error('Failed to read clipboard', error)
    }
  }, [setValue, detectAddressType])

  const handleInvoiceChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const input = e.target.value
      detectAddressType(input)
    },
    [detectAddressType]
  )

  // Function to get the minimum amount for a given address type
  const getMinAmount = useCallback(() => {
    // Always consider fee and dust limit for on-chain btc transactions
    if (addressType === 'bitcoin' && assetId === BTC_ASSET_ID) {
      return bitcoinUnit === 'SAT' ? DUST_LIMIT_SATS : DUST_LIMIT_SATS / 1e8
    }

    // For lightning payments, need to use a limit based on invoice or capacity
    if (addressType === 'lightning') {
      // RGB asset payment over Lightning: min is one base unit of the asset
      if (decodedInvoice?.asset_id && assetId !== BTC_ASSET_ID) {
        const assetInfo = (assets.data?.nia || []).find(
          (a: any) => a.asset_id === assetId
        )
        const precision = assetInfo?.precision ?? 0
        return precision > 0 ? 1 / Math.pow(10, precision) : 1
      }
      if (decodedInvoice?.amt_msat) {
        // BTC Lightning invoice with amount: use that as the min
        const sats = msatToSat(decodedInvoice.amt_msat)
        return bitcoinUnit === 'SAT' ? sats : sats / 1e8
      }
      return bitcoinUnit === 'SAT' ? 1 : 1 / 1e8
    }

    return (
      1 /
      Math.pow(10, getAssetPrecision(assetId, bitcoinUnit, assets.data?.nia))
    )
  }, [addressType, assetId, bitcoinUnit, decodedInvoice, assets.data?.nia])

  const getMinAmountMessage = useCallback(() => {
    if (assetId === BTC_ASSET_ID) {
      const min = getMinAmount()
      return bitcoinUnit === 'SAT' ? `${min} sats` : `${min.toFixed(8)} BTC`
    }

    const assetInfo = (assets.data?.nia || []).find(
      (a: any) => a.asset_id === assetId
    )
    const ticker =
      assetInfo?.ticker || t('withdrawModal.main.labels.unknownAsset')
    const precision = getAssetPrecision(assetId, bitcoinUnit, assets.data?.nia)
    const minAmount = 1 / Math.pow(10, precision)
    return t('withdrawModal.form.amount.minAssetAmount', {
      amount: minAmount,
      ticker,
    })
  }, [assetId, assets.data?.nia, bitcoinUnit, getMinAmount, t])

  // Lightning spends channel money, not the on-chain balance.
  const lightningBtc = addressType === 'lightning' && !decodedInvoice?.asset_id
  const availableBalance = lightningBtc
    ? Math.floor(maxLightningCapacity / 1000)
    : assetBalance

  const onSubmit = useCallback(
    async (data: Fields) => {
      if (validationMessage?.type === 'error') {
        toast.error(validationMessage.message, {
          autoClose: 5000,
        })
        return
      }

      if (data.asset_id !== BTC_ASSET_ID) {
        const assetExists = (assets.data?.nia || []).some(
          (asset: any) => asset.asset_id === data.asset_id
        )
        if (!assetExists) {
          toast.error(t('withdrawModal.main.errors.assetMissing'), {
            autoClose: 5000,
          })
          return
        }
      }

      if (availableBalance === 0) {
        const assetInfo =
          data.asset_id === BTC_ASSET_ID
            ? null
            : (assets.data?.nia || []).find(
                (a: any) => a.asset_id === data.asset_id
              )
        const ticker =
          assetInfo?.ticker ||
          (data.asset_id === BTC_ASSET_ID
            ? 'BTC'
            : t('withdrawModal.main.labels.assetFallback'))
        toast.error(
          t('withdrawModal.main.errors.zeroBalance', { asset: ticker }),
          {
            autoClose: 5000,
          }
        )
        return
      }

      const formattedData = { ...data }

      if (addressType === 'rgb') {
        if (data.asset_id === BTC_ASSET_ID) {
          toast.error(t('withdrawModal.main.errors.assetMissing'), {
            autoClose: 5000,
          })
          return
        }
        const display = (raw: number, locale?: string) =>
          formatAssetAmountWithPrecision(
            raw,
            data.asset_id,
            bitcoinUnit,
            assets.data?.nia,
            locale
          )
        // The invoice's own amount is what gets sent, whatever the asset.
        const requested = decodedRgbInvoice?.assignment
          ? getAssignmentAmount(decodedRgbInvoice.assignment)
          : 0
        if (requested)
          formattedData.amount = display(requested, 'en-US').replace(
            /,/g,
            ''
          ) as never
        const raw = parseAssetAmountWithPrecision(
          String(formattedData.amount ?? ''),
          data.asset_id,
          bitcoinUnit,
          assets.data?.nia
        )
        if (raw > assetBalance) {
          toast.error(
            t('withdrawModal.main.errors.onchainExceedsBalance', {
              amount: display(raw),
              balance: display(assetBalance),
            }),
            {
              autoClose: 5000,
            }
          )
          return
        }
      }

      // For Lightning payments, verify capacity one more time before proceeding to confirmation
      if (data.network === 'lightning' && decodedInvoice) {
        // Only check capacity for BTC invoices with an amount
        const amtMsat = decodedInvoice?.amt_msat || 0
        if (amtMsat > 0 && !decodedInvoice.asset_id) {
          const invoiceAmountSats = amtMsat / 1000
          const maxCapacitySats = maxLightningCapacity / 1000

          // Final capacity check
          if (amtMsat > maxLightningCapacity) {
            toast.error(
              t('withdrawModal.main.errors.capacityToast', {
                amount: invoiceAmountSats.toLocaleString(),
                capacity: maxCapacitySats.toLocaleString(),
              }),
              {
                autoClose: 5000,
              }
            )
            return
          }
        }
      }

      if (formattedData.network === 'lightning' && decodedInvoice) {
        // Set the decoded invoice in the formatted data
        formattedData.decodedInvoice = decodedInvoice

        if (decodedInvoice.asset_id && decodedInvoice.asset_amount) {
          // RGB Lightning Invoice with fixed asset amount
          formattedData.asset_id = decodedInvoice.asset_id
          formattedData.amount = decodedInvoice.asset_amount
        } else if (decodedInvoice.asset_id && !decodedInvoice.asset_amount) {
          // RGB Lightning Invoice without a fixed asset amount —
          // user provides the asset amount via the form (display units)
          formattedData.asset_id = decodedInvoice.asset_id
          const cleanAmount = String(formattedData.amount ?? '').replace(
            /,/g,
            ''
          )
          const amountValue = Number(cleanAmount)
          if (!cleanAmount || isNaN(amountValue) || amountValue <= 0) {
            toast.error(t('withdrawModal.main.errors.zeroAmountRequired'), {
              autoClose: 5000,
            })
            return
          }
        } else if ((decodedInvoice?.amt_msat || 0) > 0) {
          // Standard BTC Lightning invoice - convert using helpers
          const amountSats = msatToSat(decodedInvoice.amt_msat || 0)
          formattedData.asset_id = BTC_ASSET_ID // Ensure asset_id is set to BTC

          // Convert to the appropriate unit based on user's setting
          if (bitcoinUnit === 'SAT') {
            formattedData.amount = amountSats
          } else {
            // Convert satoshis to BTC
            formattedData.amount = amountSats / 100000000
          }
        } else {
          // Zero-amount invoice - use user-entered amount from form
          formattedData.asset_id = BTC_ASSET_ID
          // formattedData.amount is already set from form input
          // Validate that amount was provided
          const amountValue = Number(formattedData.amount)
          if (!formattedData.amount || amountValue <= 0) {
            toast.error(t('withdrawModal.main.errors.zeroAmountRequired'), {
              autoClose: 5000,
            })
            return
          }
        }
      }

      setPendingData({
        ...formattedData,
        decodedInvoice:
          formattedData.network === 'lightning' ? decodedInvoice : null,
      } as Fields)

      setShowConfirmation(true)
    },
    [
      validationMessage,
      assetBalance,
      addressType,
      availableBalance,
      decodedRgbInvoice,
      BTC_ASSET_ID,
      decodedInvoice,
      bitcoinUnit,
      maxLightningCapacity,
      assets.data?.nia,
      t,
    ]
  )

  // Wallet transactions right now (fresh from the node), or null on error.
  const snapshotTransactions = async () => {
    const query = dispatch(
      nodeApi.endpoints.listTransactions.initiate(undefined, {
        forceRefetch: true,
      })
    )
    try {
      return (await query.unwrap())?.transactions ?? []
    } catch {
      return null
    } finally {
      query.unsubscribe()
    }
  }

  const describeSent = (
    kind: SentSummary['kind'],
    reference?: string | null
  ): SentSummary =>
    buildSentSummary(
      pendingRef.current,
      kind,
      reference,
      bitcoinUnit,
      getAllRgbAssets(assets.data)
    )

  const handleConfirmedSubmit = useCallback(async () => {
    if (!pendingData) return

    // Final check for Lightning payments before sending
    if (pendingData.network === 'lightning' && pendingData.decodedInvoice) {
      // Check channel capacity for BTC invoices
      const pendingAmtMsat = pendingData.decodedInvoice.amt_msat || 0
      if (pendingAmtMsat > 0 && !pendingData.decodedInvoice.asset_id) {
        const invoiceAmountSats = pendingAmtMsat / 1000
        const maxCapacitySats = maxLightningCapacity / 1000

        if (pendingAmtMsat > maxLightningCapacity) {
          setValidationMessage({
            message: t('withdrawModal.main.errors.lightningCapacityNeeded', {
              amount: invoiceAmountSats.toLocaleString(),
              capacity: maxCapacitySats.toLocaleString(),
            }),
            type: 'error',
          })
          return
        }
      }
    }

    setIsConfirming(true)
    setValidationMessage(null)
    setPaymentStatus(null)

    try {
      if (pendingData.network === 'lightning') {
        if (!pendingData.address.startsWith('ln')) {
          throw new Error(
            t('withdrawModal.main.errors.invalidLightningInvoice')
          )
        }

        logger.debug('Processing Lightning payment...')

        try {
          // Check if this is a zero-amount invoice and prepare amount parameter
          const paymentParams: any = {
            invoice: pendingData.address,
          }

          // RGB Lightning invoice without a fixed asset amount: pass
          // asset_id + asset_amount (in raw base units) to the node.
          if (
            pendingData.decodedInvoice?.asset_id &&
            !pendingData.decodedInvoice.asset_amount
          ) {
            const rawAssetAmount = parseAssetAmountWithPrecision(
              String(pendingData.amount ?? ''),
              pendingData.decodedInvoice.asset_id,
              bitcoinUnit,
              assets.data?.nia
            )
            paymentParams.asset_id = pendingData.decodedInvoice.asset_id
            paymentParams.asset_amount = Math.floor(rawAssetAmount)
          } else if (
            pendingData.decodedInvoice &&
            (!pendingData.decodedInvoice.amt_msat ||
              pendingData.decodedInvoice.amt_msat === 0)
          ) {
            // Zero-amount BTC invoice: convert user-entered amount to msat
            paymentParams.amt_msat = toMsat(
              Number(pendingData.amount),
              bitcoinUnit
            )
          }

          const res = await sendPayment(paymentParams).unwrap()

          // Ensure payment hash is set for tracking
          if (
            pendingData.decodedInvoice &&
            pendingData.decodedInvoice.payment_hash
          ) {
            setPaymentHash(pendingData.decodedInvoice.payment_hash)
          }

          // Use the status directly from the response
          setPaymentStatus((res.status as PaymentStatus) || null)

          if (res.status === HTLCStatus.Pending) {
            logger.debug('Payment initiated - polling for status updates')
            // Important: Set isPollingStatus in a separate statement to ensure React batches state updates correctly
            setIsPollingStatus(true)
          } else if (res.status === HTLCStatus.Succeeded) {
            logger.debug('Payment succeeded immediately')

            setIsPollingStatus(false)
            setIsConfirming(false)
            setShowConfirmation(false)
            setSent(
              describeSent(
                'lightning',
                res.payment_hash ?? pendingData.decodedInvoice?.payment_hash
              )
            )
            setPendingData(null)
          } else {
            logger.debug('Payment failed immediately:', res.status)
            const failureMsg = t(
              'withdrawModal.main.errors.lightningImmediateFailure',
              { status: res.status }
            )

            // Reset all states and go back to form to allow editing
            setIsPollingStatus(false)
            setIsConfirming(false)
            setPaymentStatus(null)
            setShowConfirmation(false) // Go back to form
            setValidationMessage({
              message: failureMsg,
              type: 'error',
            })
          }
        } catch (error: any) {
          logger.error('Lightning payment error:', error)

          // Extract detailed error information for Lightning payments
          let errorMessage = t('withdrawModal.main.errors.unknownPayment')

          if (error?.data?.error) {
            errorMessage = error.data.error
          } else if (error?.data?.message) {
            errorMessage = error.data.message
          } else if (error?.message) {
            errorMessage = error.message
          } else if (typeof error === 'string') {
            errorMessage = error
          }

          const fullErrorMessage = t(
            'withdrawModal.main.errors.lightningFailedDetailed',
            { error: errorMessage }
          )

          // Also show in toast for immediate visibility
          toast.error(fullErrorMessage, {
            autoClose: 8000,
          })

          // Reset all states and go back to form to allow editing
          setIsConfirming(false)
          setIsPollingStatus(false)
          setPaymentStatus(null) // Clear payment status to prevent overlay
          setShowConfirmation(false) // Go back to form
          setValidationMessage({
            message: fullErrorMessage,
            type: 'error',
          })
        }
      } else if (pendingData.network === 'on-chain') {
        if (pendingData.asset_id === BTC_ASSET_ID) {
          // Use conversion helpers for BTC amount
          const amountInSats =
            bitcoinUnit === 'SAT'
              ? Math.round(Number(pendingData.amount))
              : BTCtoSatoshi(Number(pendingData.amount))

          const before = await snapshotTransactions()
          const btcRes = await sendBtc({
            address: pendingData.address ?? '',
            amount: amountInSats,
            fee_rate:
              pendingData.fee_rate !== 'custom'
                ? feeEstimations[
                    pendingData.fee_rate as keyof typeof feeEstimations
                  ]
                : Math.max(1, Math.round(customFee)),
          }).unwrap()

          let txid = (btcRes as { txid?: string } | undefined)?.txid
          if (!txid && before) {
            const after = await snapshotTransactions()
            if (after)
              txid = findNewOutgoingTxid(
                before.map((tx) => tx.txid),
                after
              )
          }
          setSent(describeSent('onchain', txid))
        } else {
          const assetInfo = (assets.data?.nia || []).find(
            (a: any) => a.asset_id === pendingData.asset_id
          )
          const ticker =
            assetInfo?.ticker || t('withdrawModal.main.labels.unknownAsset')
          const rawAmount = parseAssetAmountWithPrecision(
            (pendingData.amount || 0).toString(),
            pendingData.asset_id,
            bitcoinUnit,
            assets.data?.nia
          )

          logger.debug(
            `Sending RGB asset ${ticker} with amount ${pendingData.amount} (raw: ${rawAmount})`
          )

          let res: any

          if (pendingData.address.startsWith('rgb') && decodedRgbInvoice) {
            if (!decodedRgbInvoice.recipient_id) {
              throw new Error(
                t('withdrawModal.main.errors.rgbMissingRecipient')
              )
            }
            if (
              !decodedRgbInvoice.transport_endpoints ||
              decodedRgbInvoice.transport_endpoints.length === 0
            ) {
              throw new Error(
                t('withdrawModal.main.errors.rgbMissingTransport')
              )
            }

            // For RGB asset transfers, always use a Fungible assignment
            // If the invoice has a specific amount in its assignment, use that, otherwise use the raw amount
            let assignmentAmount = rawAmount
            if (
              decodedRgbInvoice.assignment?.type === 'Fungible' &&
              decodedRgbInvoice.assignment.value
            ) {
              assignmentAmount = decodedRgbInvoice.assignment.value
            }
            // Never send an amount other than the one that was confirmed.
            if (Math.round(rawAmount) !== assignmentAmount)
              throw new Error(t('sendView.amountChanged'))

            // Check if recipient is witness type and provide witness_data
            let witnessData:
              { amount_sat: number; blinding?: number } | undefined = undefined
            if (decodedRgbInvoice.recipient_type === 'Witness') {
              // Witness recipients need witness_data: the sats funding the witness UTXO.
              const witnessAmountSat = pendingData.witness_amount_sat || 1200
              if (!witnessAmountSat || witnessAmountSat < 512) {
                throw new Error(
                  t('withdrawModal.main.errors.witnessAmountTooLow')
                )
              }
              witnessData = {
                amount_sat: witnessAmountSat,
              }
            }

            const targetAssetId =
              decodedRgbInvoice.asset_id || pendingData.asset_id
            // p2pd reads encryption and expiry from the original RGB invoice.
            const p2pWallet = !!getWalletOverride()
            if (!p2pWallet && !transportEndpoint) {
              throw new Error(
                t('withdrawModal.main.errors.proxyEndpointMissing')
              )
            }
            const recipient = {
              ...recipientFromInvoice(decodedRgbInvoice, assignmentAmount),
              ...(p2pWallet ? { invoice: pendingData.address } : {}),
              ...(witnessData ? { witness_data: witnessData } : {}),
            }
            res = await sendRgb({
              donation: pendingData.donation || false,
              expiration_timestamp: transferExpiration(
                decodedRgbInvoice.expiration_timestamp
              ),
              fee_rate:
                pendingData.fee_rate !== 'custom'
                  ? feeEstimations[
                      pendingData.fee_rate as keyof typeof feeEstimations
                    ]
                  : Math.max(1, Math.round(customFee)),
              min_confirmations: 1,
              recipient_map: { [targetAssetId]: [recipient] },
              ...(p2pWallet
                ? {}
                : { sender_transport_endpoint: transportEndpoint }),
            }).unwrap()
          } else {
            // A bare recipient ID lacks the key the node needs to deliver to it.
            throw new Error(t('withdrawModal.main.errors.rgbMissingRecipient'))
          }

          if ('error' in res) {
            throw new Error(
              (res.error as ApiError)?.data?.error ||
                t('withdrawModal.main.errors.rgbPaymentFailed')
            )
          }
          setSent(
            describeSent('rgb', (res as { txid?: string } | undefined)?.txid)
          )
        }

        setShowConfirmation(false)
        setPendingData(null)
        setIsConfirming(false)
      }
    } catch (error: any) {
      logger.error('Withdrawal error:', error)

      // Check if this is a UTXO-related error and handle with CreateUTXOModal
      const wasHandled = handleApiError(
        error,
        'issuance',
        0,
        handleConfirmedSubmit
      )
      if (wasHandled) {
        setIsConfirming(false)
        setShowConfirmation(false)
        return
      }

      // Extract more detailed error information
      let errorMessage = t('withdrawModal.main.errors.withdrawalFailedDefault')

      if (error?.data?.error) {
        // API error with detailed message
        errorMessage = error.data.error
      } else if (error?.data?.message) {
        // Alternative API error format
        errorMessage = error.data.message
      } else if (error?.message) {
        // Standard error message
        errorMessage = error.message
      } else if (typeof error === 'string') {
        // String error
        errorMessage = error
      }

      // Translate known, cryptic node errors into a clear, actionable message.
      // Falls back to the raw message when the error is not recognised.
      const friendlyKey = resolveRgbPaymentErrorKey(errorMessage)
      if (friendlyKey) {
        errorMessage = t(friendlyKey, { network: walletNetwork })
      }

      // Show detailed error in toast
      toast.error(
        t('withdrawModal.main.errors.withdrawalFailedToast', {
          error: errorMessage,
        }),
        {
          autoClose: 8000, // Longer time for reading detailed errors
        }
      )

      // Reset all confirmation states to allow user to go back and edit
      setIsConfirming(false)
      setIsPollingStatus(false)
      setPaymentStatus(null) // Clear payment status to prevent overlay from showing

      // Go back to the form to allow user to edit the amount
      setShowConfirmation(false)

      // Always set validation error to show in the form
      setValidationMessage({
        message: t('withdrawModal.main.errors.withdrawalFailedDetails', {
          error: errorMessage,
        }),
        type: 'error',
      })
    }
  }, [
    pendingData,
    bitcoinUnit,
    sendPayment,
    sendBtc,
    feeEstimations,
    customFee,
    assets.data?.nia,
    decodedRgbInvoice,
    sendRgb,
    transportEndpoint,
    dispatch,
    t,
    handleApiError,
  ])

  // Effect to fetch fee estimations when necessary
  useEffect(() => {
    const fetchFees = async () => {
      if (network !== 'on-chain') return

      try {
        const [slow, normal, fast] = await Promise.all([
          estimateFee({ blocks: 6 }).unwrap(),
          estimateFee({ blocks: 3 }).unwrap(),
          estimateFee({ blocks: 1 }).unwrap(),
        ])
        setFeeEstimations({
          fast: Math.max(1, Math.round(fast?.fee_rate || 0)),
          normal: Math.max(1, Math.round(normal?.fee_rate || 0)),
          slow: Math.max(1, Math.round(slow?.fee_rate || 0)),
        })
      } catch (error) {
        logger.error('Failed to fetch fee estimates:', error)
      }
    }

    fetchFees()
  }, [network, estimateFee])

  // Effect to fetch initial balance for the selected asset
  useEffect(() => {
    fetchAssetBalance(assetId, getAssetBalanceMode(assetId))
  }, [assetId, fetchAssetBalance, getAssetBalanceMode])

  // Define a wrapper function for setValue to fix type mismatch issue
  const setValueWrapper = (name: string, value: any) => {
    // We know that name is a valid key of Fields
    setValue(name as keyof Fields, value)
  }

  // Function to clear validation errors - helps users fix errors more easily
  const clearValidationError = useCallback(() => {
    setValidationMessage(null)
  }, [])

  return (
    <>
      <div className="flex flex-col">
        <div className="mb-5 flex items-center gap-3">
          <h3 className="flex-1 text-xl font-bold text-content-primary">
            {sent
              ? t('withdrawModal.sent.title', 'Payment sent')
              : showConfirmation
                ? t('sendView.check')
                : t('ia.send')}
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

        <div>
          {sent ? (
            <SentPanel
              onDone={() => dispatch(uiSliceActions.setModal({ type: 'none' }))}
              summary={sent}
            />
          ) : showConfirmation ? (
            <ConfirmationModal
              assets={assets}
              availableAssets={availableAssets}
              bitcoinUnit={bitcoinUnit}
              customFee={customFee}
              feeRates={feeRates}
              isConfirming={isConfirming}
              isPollingStatus={isPollingStatus}
              onCancel={() => {
                setShowConfirmation(false)
                // If polling was active when cancelled from confirmation screen, stop it.
                if (isPollingStatus) {
                  setIsPollingStatus(false)
                  setPaymentStatus(null) // Reset status
                  setValidationMessage(null) // Clear any polling error
                  setIsConfirming(false) // Stop loading indicator
                }
              }}
              onConfirm={handleConfirmedSubmit}
              paymentHash={paymentHash}
              paymentStatus={paymentStatus}
              pendingData={pendingData}
              validationMessage={validationMessage}
            />
          ) : (
            <WithdrawForm
              addressType={addressType}
              assetBalance={availableBalance}
              assetId={assetId}
              assets={assets}
              availableAssets={availableAssets}
              bitcoinUnit={bitcoinUnit}
              clearValidationError={clearValidationError}
              customFee={customFee}
              decodedInvoice={decodedInvoice}
              decodedRgbInvoice={decodedRgbInvoice}
              feeRate={feeRate}
              feeRates={feeRates}
              fetchAssetBalance={fetchAssetBalance}
              form={form}
              getMinAmount={getMinAmount}
              getMinAmountMessage={getMinAmountMessage}
              handleInvoiceChange={handleInvoiceChange}
              handlePasteFromClipboard={handlePasteFromClipboard}
              isDecodingInvoice={isDecodingInvoice}
              isPollingStatus={isPollingStatus}
              maxAssetCapacities={maxAssetCapacities}
              onSubmit={onSubmit}
              paymentStatus={paymentStatus}
              setCustomFee={setCustomFee}
              setShowAssetDropdown={setShowAssetDropdown}
              setValue={setValueWrapper}
              showAssetDropdown={showAssetDropdown}
              validationMessage={validationMessage}
            />
          )}
        </div>

        {!sent && !showConfirmation && (
          <Button
            className="mt-5 w-full"
            disabled={
              form.formState.isSubmitting ||
              isDecodingInvoice ||
              addressType === 'unknown' ||
              addressType === 'invalid' ||
              validationMessage?.type === 'error'
            }
            form="withdraw-form"
            size="lg"
            type="submit"
          >
            {t('depositModal.common.continue')}
          </Button>
        )}
      </div>
      <CreateUTXOModal
        error={utxoModalProps.error}
        isOpen={showUtxoModal}
        onClose={() => setShowUtxoModal(false)}
        onSuccess={() => setShowUtxoModal(false)}
        operationType="issuance"
        retryFunction={utxoModalProps.retryFunction}
      />
    </>
  )
}
