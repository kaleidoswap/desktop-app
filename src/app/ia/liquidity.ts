export interface ChannelLiquidity {
  ready?: boolean
  is_usable?: boolean
  status?: string
  inbound_balance_msat?: number
  local_balance_sat?: number
}

/** Sats a payer can push into this node. A channel that is not ready does not count. */
export function inboundSats(channels: ChannelLiquidity[]): number {
  return channels.reduce((sum, channel) => {
    if (channel.ready === false || channel.is_usable === false) return sum
    return sum + Math.floor((channel.inbound_balance_msat ?? 0) / 1000)
  }, 0)
}

/** The largest payment one channel can take. A payer may not split across channels. */
export function largestInboundSats(channels: ChannelLiquidity[]): number {
  return channels.reduce(
    (max, channel) => Math.max(max, inboundSats([channel])),
    0
  )
}

/** The largest single payment this node can send; peers cap it below the balance. */
export function largestPaymentSats(
  channels: (ChannelLiquidity & { next_outbound_htlc_limit_msat?: number })[]
): number {
  return Math.floor(
    channels.reduce(
      (max, channel) =>
        channel.ready === false || channel.is_usable === false
          ? max
          : Math.max(max, channel.next_outbound_htlc_limit_msat ?? 0),
      0
    ) / 1000
  )
}

/** Own sats in channels that are still opening. */
export function openingSats(channels: ChannelLiquidity[]): number {
  return lightningBalanceSats(
    channels.filter(
      (channel) => channel.ready === false && channel.status !== 'Closing'
    )
  )
}

export function canReceiveLightning(channels: ChannelLiquidity[]): boolean {
  return inboundSats(channels) > 0
}

export function lightningBalanceSats(channels: ChannelLiquidity[]): number {
  return channels.reduce(
    (sum, channel) => sum + (channel.local_balance_sat ?? 0),
    0
  )
}
