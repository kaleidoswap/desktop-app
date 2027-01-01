import { useEffect } from 'react'

import { nodeApi } from '../slices/nodeApi/nodeApi.slice'
import type { Transfer } from '../slices/nodeApi/types'
import { logger } from '../utils/logger'

const SYNC_MS = 20_000

/** Still moving. A request nobody paid in time never will be. */
export const isTransferOpen = (
  transfer: Transfer,
  now = Date.now() / 1000
): boolean =>
  !!transfer.status &&
  transfer.status !== 'Settled' &&
  transfer.status !== 'Failed' &&
  !(
    transfer.status === 'WaitingCounterparty' &&
    !!transfer.expiration_timestamp &&
    transfer.expiration_timestamp < now
  )

/**
 * RGB transfers only advance when the node is asked to refresh them. Without it
 * a sent asset keeps its change locked and a received one never shows up.
 */
export const useTransferSync = (enabled: boolean): void => {
  const [listTransfers] = nodeApi.endpoints.listTransfers.useLazyQuery()
  const [listAssets] = nodeApi.endpoints.listAssets.useLazyQuery()
  const [refresh] = nodeApi.useRefreshMutation()

  useEffect(() => {
    if (!enabled) return
    let busy = false
    const sync = async () => {
      if (busy) return
      busy = true
      try {
        const { transfers } = await listTransfers(undefined).unwrap()
        if (!(transfers as Transfer[]).some((row) => isTransferOpen(row)))
          return
        await refresh({}).unwrap()
        await listAssets()
      } catch (error) {
        logger.warn('Could not refresh pending RGB transfers:', error)
      } finally {
        busy = false
      }
    }
    void sync()
    const id = setInterval(() => void sync(), SYNC_MS)
    return () => clearInterval(id)
  }, [enabled, listAssets, listTransfers, refresh])
}
