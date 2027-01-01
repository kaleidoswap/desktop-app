import axios from 'axios'
import { useCallback, useEffect, useState } from 'react'

import { useAppSelector } from '../../app/store/hooks'
import { NETWORK_DEFAULTS } from '../../constants/networks'
import { nodeApi } from '../../slices/nodeApi/nodeApi.slice'

import { parseLsp, trustedLspUrl, type Lsp } from './lsp'

/** The wallet's liquidity provider, and a way to open a bitcoin channel with it. */
export function useOpenLspChannel() {
  const lspUrl = useAppSelector(
    (state) =>
      state.nodeSettings.data.default_lsp_url ||
      state.nodeSettings.data.default_maker_url
  )
  const [networkInfo] = nodeApi.endpoints.networkInfo.useLazyQuery()
  const [listPeers] = nodeApi.endpoints.listPeers.useLazyQuery()
  const [connectPeer] = nodeApi.endpoints.connectPeer.useMutation()
  const [openChannel] = nodeApi.endpoints.openChannel.useMutation()
  /** `undefined` while it is looked up, `null` when it cannot be used. */
  const [lsp, setLsp] = useState<Lsp | null>()

  const findLsp = useCallback(async (): Promise<Lsp | null> => {
    try {
      let url = lspUrl
      if (!url) {
        const { network } = await networkInfo().unwrap()
        const key = Object.keys(NETWORK_DEFAULTS).find(
          (name) => name.toLowerCase() === String(network).toLowerCase()
        )
        url = key ? NETWORK_DEFAULTS[key].default_lsp_url : ''
      }
      const base = trustedLspUrl(url)
      if (!base) return null
      const { data } = await axios.get(`${base}/api/v1/lsps1/get_info`, {
        timeout: 15_000,
      })
      return parseLsp(data?.lsp_connection_url)
    } catch {
      return null
    }
  }, [lspUrl, networkInfo])

  useEffect(() => {
    let current = true
    void findLsp().then((found) => {
      if (current) setLsp(found)
    })
    return () => {
      current = false
    }
  }, [findLsp])

  const open = async (provider: Lsp, sats: number) => {
    const { peers } = await listPeers().unwrap()
    if (!peers?.some((peer) => peer.pubkey === provider.pubkey))
      await connectPeer({ peer_pubkey_and_addr: provider.uri }).unwrap()
    return openChannel({
      capacity_sat: sats,
      peer_pubkey_and_opt_addr: provider.uri,
    }).unwrap()
  }
  return { lsp, open }
}
