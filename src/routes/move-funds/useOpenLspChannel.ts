import axios from 'axios'

import { useAppSelector } from '../../app/store/hooks'
import { NETWORK_DEFAULTS } from '../../constants/networks'
import { nodeApi } from '../../slices/nodeApi/nodeApi.slice'

export class LspUnavailableError extends Error {}

/** Opens a bitcoin channel of `sats` with the wallet's liquidity provider. */
export function useOpenLspChannel() {
  const account = useAppSelector((state) => state.nodeSettings.data)
  const [networkInfo] = nodeApi.endpoints.networkInfo.useLazyQuery()
  const [listPeers] = nodeApi.endpoints.listPeers.useLazyQuery()
  const [connectPeer] = nodeApi.endpoints.connectPeer.useMutation()
  const [openChannel] = nodeApi.endpoints.openChannel.useMutation()

  const findLsp = async (): Promise<string> => {
    const { network } = await networkInfo().unwrap()
    const key = Object.keys(NETWORK_DEFAULTS).find(
      (name) => name.toLowerCase() === String(network).toLowerCase()
    )
    const url = (
      account.default_lsp_url ||
      account.default_maker_url ||
      (key ? NETWORK_DEFAULTS[key].default_lsp_url : '')
    ).replace(/\/+$/, '')
    if (!url) throw new LspUnavailableError()
    try {
      const { data } = await axios.get(`${url}/api/v1/lsps1/get_info`, {
        timeout: 15_000,
      })
      if (!data?.lsp_connection_url) throw new LspUnavailableError()
      return data.lsp_connection_url
    } catch {
      throw new LspUnavailableError()
    }
  }

  return async (sats: number) => {
    const lsp = await findLsp()
    const pubkey = lsp.split('@')[0]
    const { peers } = await listPeers().unwrap()
    if (!peers?.some((peer) => peer.pubkey === pubkey))
      await connectPeer({ peer_pubkey_and_addr: lsp }).unwrap()
    return openChannel({
      capacity_sat: sats,
      peer_pubkey_and_opt_addr: lsp,
    }).unwrap()
  }
}
