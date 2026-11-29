export interface ChannelLiquidity {
  ready?: boolean
  is_usable?: boolean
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

export function canReceiveLightning(channels: ChannelLiquidity[]): boolean {
  return inboundSats(channels) > 0
}

export function lightningBalanceSats(channels: ChannelLiquidity[]): number {
  return channels.reduce(
    (sum, channel) => sum + (channel.local_balance_sat ?? 0),
    0
  )
}
