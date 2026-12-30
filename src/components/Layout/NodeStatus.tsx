import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { useAppSelector } from '../../app/store/hooks'
import { nodeApi } from '../../slices/nodeApi/nodeApi.slice'

/** The node's state, on every page. `live` is false while the trading wallet answers the general calls. */
export function NodeStatus({
  live,
  onClick,
  to,
}: {
  live: boolean
  onClick?: () => void
  to: string
}) {
  const { t, i18n } = useTranslation()
  const name = useAppSelector((state) => state.nodeSettings.data.name)
  const reachability = useAppSelector((state) => state.node.reachability)
  const read = Boolean(name) && reachability === 'reachable'
  const { data: chain } = nodeApi.useNetworkInfoQuery(undefined, {
    pollingInterval: 30_000,
    skip: !read || !live,
  })
  // While live, share the pages' own list so the two never disagree.
  const { data: list } = nodeApi.useListChannelsQuery(undefined, {
    pollingInterval: 30_000,
    skip: !read || !live,
  })
  const { data: connectedList } = nodeApi.useConnectedNodeChannelsQuery(
    undefined,
    { pollingInterval: 30_000, skip: !read || live }
  )
  const channels = read ? (live ? list : connectedList)?.channels : undefined
  const height = read && live ? chain?.height : undefined
  const [label, dot] = !name
    ? ['none', 'bg-content-tertiary']
    : reachability === 'reachable'
      ? ['connected', 'bg-status-success']
      : reachability === 'unreachable'
        ? ['offline', 'bg-status-danger']
        : ['checking', 'bg-status-warning']

  return (
    <Link
      className="mt-2 block rounded-xl bg-surface-card px-3.5 py-3 text-sm leading-relaxed text-content-secondary transition-colors hover:bg-surface-overlay"
      onClick={onClick}
      to={to}
    >
      <span className="flex items-center gap-2 font-medium text-content-primary">
        <span aria-hidden className={`size-2 shrink-0 rounded-full ${dot}`} />
        {t(`marketNode.${label}`)}
      </span>
      {!name && <span className="block">{t('marketNode.connect')}</span>}
      {channels && (
        <span className="block">
          {t('marketNode.activeChannels', {
            active: channels.filter((channel) => channel.is_usable).length,
            total: channels.length,
          })}
        </span>
      )}
      {!!height && (
        <span className="block tabular-nums">
          {t('marketNode.blockHeight', {
            height: height.toLocaleString(i18n.resolvedLanguage),
          })}
        </span>
      )}
    </Link>
  )
}
