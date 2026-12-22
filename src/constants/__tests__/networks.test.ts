import { describe, expect, it } from 'vitest'

import { getDefaultMakerUrls, NETWORK_DEFAULTS } from '../networks'

describe('NETWORK_DEFAULTS', () => {
  it('has no default maker or LSP on mainnet', () => {
    expect(NETWORK_DEFAULTS.Mainnet.default_maker_url).toBe('')
    expect(NETWORK_DEFAULTS.Mainnet.default_lsp_url).toBe('')
    expect(getDefaultMakerUrls('Mainnet')).toEqual([])
  })

  it('does not reference retired KaleidoSwap API hosts', () => {
    const json = JSON.stringify(NETWORK_DEFAULTS)
    for (const host of [
      '//api.kaleidoswap.com',
      'api.testnet.kaleidoswap.com',
      'api.staging.kaleidoswap.com',
      'api.regtest.kaleidoswap.com',
      'api.mutinynet2.kaleidoswap.com',
    ]) {
      expect(json).not.toContain(host)
    }
  })

  it('uses RGB proxies that speak protocol 1.0', () => {
    expect(JSON.stringify(NETWORK_DEFAULTS)).not.toContain('/0.2/')
  })

  it('keeps the Mutinynet indexer separate from public Signet', () => {
    expect(NETWORK_DEFAULTS.SignetCustom.indexer_url).toBe(
      'https://esplora.mutinynet.kaleidoswap.com'
    )
    expect(NETWORK_DEFAULTS.Signet.indexer_url).toBe('')
  })

  it('seeds Mutinynet with its public maker', () => {
    expect(getDefaultMakerUrls('SignetCustom')).toEqual([
      'https://api.signet.kaleidoswap.com/',
    ])
  })
})
