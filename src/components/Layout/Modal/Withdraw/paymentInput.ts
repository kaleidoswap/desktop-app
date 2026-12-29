/** Bitcoin that leaves the wallet together with an asset invoice, in sats. */
export function carrierSats(
  invoice?: { asset_id?: string | null; amt_msat?: number | null } | null
): number {
  return invoice?.asset_id ? Math.ceil((invoice.amt_msat ?? 0) / 1000) : 0
}

export interface PaymentInput {
  /** What to pay: an address or an invoice, without its URI wrapping. */
  target: string
  /** Amount asked by a unified code, when it is paid on-chain. */
  sats?: number
}

/**
 * Unwraps `lightning:` and `bitcoin:` codes. A unified code carries both an
 * address and an invoice: Lightning is used when `canPayLightning` allows it.
 */
export function readPaymentInput(
  raw: string,
  canPayLightning: (sats: number | undefined) => boolean
): PaymentInput {
  const input = raw.trim()
  const [, scheme, rest] = /^(bitcoin|lightning):(?:\/\/)?(.*)$/is.exec(
    input
  ) ?? [undefined, undefined, '']
  if (!scheme) return { target: lowerInvoice(input) }
  if (scheme.toLowerCase() === 'lightning')
    return { target: lowerInvoice(rest) }

  const [address, query = ''] = rest.split('?')
  const params = new Map(
    [...new URLSearchParams(query)].map(([key, value]) => [
      key.toLowerCase(),
      value,
    ])
  )
  const btc = Number(params.get('amount'))
  const sats = btc > 0 ? Math.round(btc * 100_000_000) : undefined
  const invoice = params.get('lightning')
  if (invoice && (!address || canPayLightning(sats)))
    return { target: lowerInvoice(invoice) }
  return { sats, target: lowerInvoice(address) }
}

/** Bech32 codes are often printed in capitals; the node wants lower case. */
function lowerInvoice(value: string): string {
  return /^(LN|BC1|TB1|BCRT1)[0-9A-Z]+$/.test(value)
    ? value.toLowerCase()
    : value
}
