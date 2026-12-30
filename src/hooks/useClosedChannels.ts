import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'react-toastify'

import { useAppSelector } from '../app/store/hooks'
import {
  closingAccount,
  noticeClosedChannels,
} from '../helpers/closingChannels'
import { nodeApi } from '../slices/nodeApi/nodeApi.slice'
import { logger } from '../utils/logger'

const CHECK_MS = 30_000

/** Keeps the funds of a channel visible when the other node closes it. */
export const useClosedChannels = (enabled: boolean): void => {
  const { t } = useTranslation()
  const account = useAppSelector((state) =>
    closingAccount(state.nodeSettings.data)
  )
  const [nodeInfo] = nodeApi.endpoints.connectedNodeInfo.useLazyQuery()
  const [listChannels] = nodeApi.endpoints.connectedNodeChannels.useLazyQuery()

  useEffect(() => {
    if (!enabled) return
    let live = true
    const check = async () => {
      try {
        const { pubkey } = await nodeInfo().unwrap()
        const list = await listChannels().unwrap()
        if (!live || !pubkey || !list?.channels) return
        if (noticeClosedChannels(account, pubkey, list.channels))
          toast.info(t('closeChannelModal.closedElsewhere'))
      } catch (error) {
        logger.warn('Could not check for closed channels:', error)
      }
    }
    void check()
    const id = setInterval(() => void check(), CHECK_MS)
    return () => {
      live = false
      clearInterval(id)
    }
  }, [account, enabled, listChannels, nodeInfo, t])
}
