import type { RlnClient, UnlockRequest } from '@kaleidoswap/rln-sdk'
import { describe, expect, it, vi } from 'vitest'

import { NodeApiWrapper } from '../node-api-wrapper'

const evmChain = {
  max_mint_lock_blocks: 10,
  min_mint_lock_blocks: 1,
  rpc_url: 'https://evm.example.com',
}
const request = {
  announce_addresses: [],
  evm_chains: { '1': evmChain },
  indexer_url: 'https://esplora.example.com',
  password: 'walletpw',
} as unknown as UnlockRequest

const wrapperWith = (unlockWallet: ReturnType<typeof vi.fn>) =>
  new NodeApiWrapper({ unlockWallet } as unknown as RlnClient)

describe('unlockWallet', () => {
  it.each([
    'Invalid EVM RPC URL: connection refused',
    'EVM chain ID mismatch: expected chain ID 1, the RPC endpoint is on chain ID 5',
  ])('unlocks without the EVM chains when they fail (%s)', async (message) => {
    const unlock = vi
      .fn()
      .mockRejectedValueOnce(new Error(message))
      .mockResolvedValueOnce(undefined)
    expect((await wrapperWith(unlock).unlockWallet(request)).error).toBe(
      undefined
    )
    expect(unlock).toHaveBeenLastCalledWith({ ...request, evm_chains: {} })
  })

  it('does not retry any other failure', async () => {
    const unlock = vi.fn().mockRejectedValue(new Error('Invalid password'))
    expect(
      (await wrapperWith(unlock).unlockWallet(request)).error
    ).toBeDefined()
    expect(unlock).toHaveBeenCalledTimes(1)
  })
})
