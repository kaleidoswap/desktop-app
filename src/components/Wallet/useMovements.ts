import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { nodeApi } from '../../slices/nodeApi/nodeApi.slice'
import type { Transfer } from '../../slices/nodeApi/types'
import { recentMovements, type Movement } from './movements'

/** The last few movements of the wallet that currently answers the node API. */
export function useMovements(
  assetIds: string[] | undefined,
  enabled = true
): {
  movements: Movement[] | null
  refresh: () => Promise<void>
  transfers: Record<string, Transfer[]>
} {
  const [payments, paymentsResult] =
    nodeApi.endpoints.listPayments.useLazyQuery()
  const [transactions, transactionsResult] =
    nodeApi.endpoints.listTransactions.useLazyQuery()
  const [swaps, swapsResult] = nodeApi.endpoints.listSwaps.useLazyQuery()
  const [listTransfers] = nodeApi.endpoints.listTransfers.useLazyQuery()
  const [transfers, setTransfers] = useState<Record<string, Transfer[]>>({})
  const request = useRef<symbol | null>(null)
  const key = assetIds?.join()

  const refresh = useCallback(async () => {
    if (!enabled) return
    const current = Symbol()
    request.current = current
    const ids = key ? key.split(',') : []
    const [, , , rows] = await Promise.all([
      payments(),
      transactions(),
      swaps(),
      Promise.all(
        ids.map(
          async (id) =>
            [id, (await listTransfers(id)).data?.transfers ?? []] as const
        )
      ),
    ])
    if (request.current === current)
      setTransfers(Object.fromEntries(rows) as Record<string, Transfer[]>)
  }, [enabled, key, listTransfers, payments, swaps, transactions])

  useEffect(() => {
    void refresh()
    const id = setInterval(() => void refresh(), 30_000)
    return () => {
      request.current = null
      clearInterval(id)
    }
  }, [refresh])

  const settled = !paymentsResult.isUninitialized && !paymentsResult.isLoading
  const movements = useMemo(
    () =>
      settled
        ? recentMovements({
            payments: paymentsResult.data?.payments,
            swaps: swapsResult.data as never,
            transactions: transactionsResult.data?.transactions as never,
            transfers,
          })
        : null,
    [
      settled,
      paymentsResult.data,
      swapsResult.data,
      transactionsResult.data,
      transfers,
    ]
  )
  return { movements, refresh, transfers }
}
