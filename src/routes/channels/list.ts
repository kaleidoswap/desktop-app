import type { Channel } from '../../slices/nodeApi/nodeApi.slice'

export type ChannelFilter =
  'all' | 'bitcoin' | 'assets' | 'attention' | 'public' | 'private'

/** Each name is also its label's key under `channels`. */
export const CHANNEL_SORTS = [
  'capacityHighToLow',
  'capacityLowToHigh',
  'outboundHighToLow',
  'inboundHighToLow',
  'mostBalanced',
  'leastBalanced',
] as const
export type ChannelSort = (typeof CHANNEL_SORTS)[number]

export function channelState(channel: Channel) {
  if (channel.status === 'Closing') return 'closing'
  if (channel.is_usable) return 'active'
  return channel.ready ? 'offline' : 'opening'
}

/** Open, but its peer cannot be reached. Opening or closing is not a problem. */
export const needsAttention = (channel: Channel) =>
  channelState(channel) === 'offline'

export function matchesFilter(channel: Channel, filter: ChannelFilter) {
  switch (filter) {
    case 'bitcoin':
      return !channel.asset_id
    case 'assets':
      return !!channel.asset_id
    case 'attention':
      return needsAttention(channel)
    case 'public':
      return channel.public === true
    case 'private':
      return channel.public === false
    default:
      return true
  }
}

const out = (channel: Channel) => channel.outbound_balance_msat ?? 0
const into = (channel: Channel) => channel.inbound_balance_msat ?? 0

/** 0 when both sides are equal, 1 when everything is on one side. */
const skew = (channel: Channel) => {
  const own = channel.asset_id
    ? (channel.asset_local_amount ?? 0)
    : out(channel)
  const peer = channel.asset_id
    ? (channel.asset_remote_amount ?? 0)
    : into(channel)
  return own + peer > 0 ? Math.abs(own - peer) / (own + peer) : 1
}

const order: Record<ChannelSort, (a: Channel, b: Channel) => number> = {
  capacityHighToLow: (a, b) => (b.capacity_sat ?? 0) - (a.capacity_sat ?? 0),
  capacityLowToHigh: (a, b) => (a.capacity_sat ?? 0) - (b.capacity_sat ?? 0),
  inboundHighToLow: (a, b) => into(b) - into(a),
  leastBalanced: (a, b) => skew(b) - skew(a),
  mostBalanced: (a, b) => skew(a) - skew(b),
  outboundHighToLow: (a, b) => out(b) - out(a),
}

export const listedChannels = (
  channels: readonly Channel[],
  filter: ChannelFilter,
  sort: ChannelSort
): Channel[] =>
  channels.filter((channel) => matchesFilter(channel, filter)).sort(order[sort])
