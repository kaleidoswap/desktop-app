import { ChevronDown, X } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'react-toastify'

import {
  getModalPortalTarget,
  getModalPositionClass,
} from '../../helpers/modalPortal'
import { getNumberLocale } from '../../helpers/number'
import { ERROR_NOT_ENOUGH_UNCOLORED, DEFAULT_UTXO_SIZE } from '../../constants'
import { nodeApi } from '../../slices/nodeApi/nodeApi.slice'
import { Button, IconButton } from '../ui'
import { logger } from '../../utils/logger'
import { extractErrorMessage } from '../../api/errors'

interface CreateUTXOModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  operationType: 'issuance' | 'channel'
  channelCapacity?: number
  error?: string
  retryFunction?: () => Promise<any>
}

export const CreateUTXOModal: React.FC<CreateUTXOModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  operationType,
  channelCapacity = 0,
  error,
  retryFunction,
}) => {
  const { t } = useTranslation()
  const [isLoading, setIsLoading] = useState(false)
  const [creationError, setCreationError] = useState<string>()
  const [feeRate, setFeeRate] = useState(0)
  const [numUtxos, setNumUtxos] = useState(() => {
    // For channel creation with no uncolored UTXOs, always use 1 UTXO
    if (
      operationType === 'channel' &&
      (error?.includes(ERROR_NOT_ENOUGH_UNCOLORED) ||
        error?.includes('No uncolored UTXOs available'))
    ) {
      return 1
    }
    return operationType === 'issuance' ? 1 : 3
  })
  const [utxoSize, setUtxoSize] = useState(() => {
    // For channel creation with no uncolored UTXOs, use the channel capacity
    if (
      operationType === 'channel' &&
      (error?.includes(ERROR_NOT_ENOUGH_UNCOLORED) ||
        error?.includes('No uncolored UTXOs available'))
    ) {
      logger.debug(
        'CreateUTXOModal: Detected channel UTXO error, using channelCapacity:',
        channelCapacity
      )
      return channelCapacity || DEFAULT_UTXO_SIZE
    }
    // Default size for issuing an asset
    if (operationType === 'issuance') {
      return DEFAULT_UTXO_SIZE
    }
    // For channel, use the channel capacity
    logger.debug(
      'CreateUTXOModal: Using channelCapacity for regular channel operation:',
      channelCapacity
    )
    return channelCapacity || DEFAULT_UTXO_SIZE
  })

  // For createutxos API
  const [createUtxos] = nodeApi.useCreateUtxosMutation()
  // For 6-block fee estimation
  const [estimateFee] = nodeApi.useLazyEstimateFeeQuery()
  // For getting BTC balance
  const [getBtcBalance, { data: btcBalanceData }] =
    nodeApi.endpoints.btcBalance.useLazyQuery()

  useEffect(() => {
    const fetchFeeRate = async () => {
      try {
        const response = await estimateFee({ blocks: 6 }).unwrap()
        const feeRate = response?.fee_rate
        if (!feeRate) {
          throw Error('Unable to calculate fee-rate')
        }
        setFeeRate(Math.max(1, Math.ceil(feeRate)))
      } catch (error) {
        logger.error('Failed to fetch fee rate:', error)
        // Default to a reasonable fee rate if we can't fetch it
        setFeeRate(1.0)
      }
    }

    if (isOpen) {
      fetchFeeRate()
      getBtcBalance()
    }
  }, [isOpen, estimateFee, getBtcBalance])

  // Update UTXO size when channelCapacity changes
  useEffect(() => {
    if (
      channelCapacity &&
      channelCapacity > 0 &&
      operationType === 'channel' &&
      (error?.includes(ERROR_NOT_ENOUGH_UNCOLORED) ||
        error?.includes('No uncolored UTXOs available'))
    ) {
      logger.debug(
        'CreateUTXOModal: Updating UTXO size based on channelCapacity:',
        channelCapacity
      )
      setUtxoSize(channelCapacity)
    }
  }, [channelCapacity, operationType, error])

  const handleCreateUTXOs = async () => {
    if (isLoading || feeRate <= 0 || insufficientBalance) return
    setCreationError(undefined)
    setIsLoading(true)

    try {
      await createUtxos({
        fee_rate: Math.round(feeRate),
        num: numUtxos,
        size: utxoSize,
        up_to: false,
      }).unwrap()

      toast.success(t('createUtxos.toasts.created', 'UTXOs created'))

      // Close the modal first
      setIsLoading(false)
      onClose()

      // If we have a retry function, call it after closing the modal
      if (retryFunction) {
        try {
          await retryFunction()
          onSuccess()
        } catch (retryError) {
          logger.error('Error retrying operation:', retryError)
          toast.error(
            t(
              'createUtxos.toasts.retryFailed',
              'UTXOs were created, but the original operation failed. Try it again.'
            )
          )
        }
      } else {
        onSuccess()
      }
    } catch (error: any) {
      const message = extractErrorMessage(error)
      setCreationError(message)
      toast.error(message)
      setIsLoading(false)
    }
  }

  const availableBalance = btcBalanceData?.vanilla?.spendable
  const totalAmount = numUtxos * utxoSize
  const insufficientBalance =
    availableBalance !== undefined && totalAmount >= availableBalance

  // Output sizes exclude the transaction fee; the node calculates the exact fee.
  // Calculate the maximum possible size based on available balance
  const maxPossibleSize =
    availableBalance !== undefined
      ? Math.floor(availableBalance / numUtxos)
      : utxoSize

  if (!isOpen) return null

  const pos = getModalPositionClass()
  const count = (value: number) => value.toLocaleString(getNumberLocale())
  const numberField =
    'mt-1.5 w-full rounded-xl bg-surface-overlay px-4 py-2.5 tabular-nums text-content-primary focus:outline-2 focus:outline-ring'

  return createPortal(
    <div
      className={`${pos} pointer-events-auto inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm`}
      onClick={onClose}
    >
      <div
        aria-label={t('setAside.title')}
        aria-modal="true"
        className="mx-4 flex max-h-[80vh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-2xl border border-border-subtle bg-surface-base p-6 text-sm"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
      >
        <div className="flex items-start gap-3">
          <h3 className="flex-1 text-xl font-bold text-content-primary">
            {t('setAside.title')}
          </h3>
          <IconButton
            aria-label={t('common.close')}
            icon={<X size={18} />}
            onClick={onClose}
            variant="ghost"
          />
        </div>
        <p className="text-content-secondary">
          {t(
            operationType === 'issuance'
              ? 'setAside.whyAsset'
              : 'setAside.whyChannel'
          )}
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl bg-surface-overlay p-4">
          <dt className="text-content-secondary">{t('setAside.setAside')}</dt>
          <dd className="text-right font-medium text-content-primary">
            {t('setAside.total', { amount: count(totalAmount) })}
          </dd>
          <dt className="text-content-secondary">{t('setAside.available')}</dt>
          <dd className="text-right text-content-primary">
            {availableBalance === undefined
              ? '…'
              : `${count(availableBalance)} sats`}
          </dd>
        </dl>
        <p className="text-content-secondary">
          {t('setAside.fee', { rate: Math.round(feeRate) })}
        </p>

        <details className="group rounded-xl bg-surface-overlay/60 px-4 py-3">
          <summary className="flex cursor-pointer list-none items-center justify-between text-content-secondary hover:text-content-primary">
            {t('setAside.advanced')}
            <ChevronDown
              aria-hidden
              className="size-4 transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="text-content-secondary">
              {t('setAside.count')}
              <input
                className={numberField}
                max="10"
                min="1"
                onChange={(e) =>
                  setNumUtxos(
                    Math.min(10, Math.max(1, parseInt(e.target.value) || 1))
                  )
                }
                type="number"
                value={numUtxos}
              />
            </label>
            <label className="text-content-secondary">
              {t('setAside.size')}
              <input
                className={numberField}
                max={maxPossibleSize}
                min={DEFAULT_UTXO_SIZE}
                onChange={(e) =>
                  setUtxoSize(
                    Math.max(
                      DEFAULT_UTXO_SIZE,
                      parseInt(e.target.value) || DEFAULT_UTXO_SIZE
                    )
                  )
                }
                type="number"
                value={utxoSize}
              />
            </label>
          </div>
        </details>

        {(insufficientBalance || creationError) && (
          <p className="text-status-danger" role="alert">
            {insufficientBalance ? t('setAside.notEnough') : creationError}
          </p>
        )}
        <Button
          className="w-full"
          disabled={isLoading || feeRate <= 0 || insufficientBalance}
          isLoading={isLoading}
          onClick={handleCreateUTXOs}
          variant="primary"
        >
          {t('setAside.action')}
        </Button>
      </div>
    </div>,
    getModalPortalTarget()
  )
}
