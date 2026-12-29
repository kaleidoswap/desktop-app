export interface Lsp {
  uri: string
  pubkey: string
  host: string
}

/** Plain http could be rewritten on the way, so it is only fine on this machine. */
export function trustedLspUrl(raw: string): string | null {
  try {
    const url = new URL(raw)
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    return url.protocol === 'https:' || (url.protocol === 'http:' && local)
      ? raw.replace(/\/+$/, '')
      : null
  } catch {
    return null
  }
}

/** Reads `pubkey@host:port`; anything else is not a provider to send money to. */
export function parseLsp(uri: unknown): Lsp | null {
  const match =
    typeof uri === 'string' &&
    /^(0[23][0-9a-f]{64})@([^\s@/]+):\d{1,5}$/i.exec(uri)
  return match ? { host: match[2], pubkey: match[1], uri: match[0] } : null
}
