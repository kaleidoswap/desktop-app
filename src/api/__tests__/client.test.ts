import { describe, expect, it, vi } from 'vitest'

vi.mock('kaleido-sdk', () => ({
  KaleidoClient: {
    create: vi.fn((config: { baseUrl: string }) => ({ config })),
  },
}))

vi.mock('@kaleidoswap/rln-sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@kaleidoswap/rln-sdk')>()),
  RlnClient: { create: vi.fn((config: unknown) => ({ config })) },
}))

import { getMakerClient, MakerNotConfiguredError } from '../client'

const stateWith = (default_maker_url?: string) => ({
  nodeSettings: {
    data: { default_maker_url, node_url: 'http://127.0.0.1:3001' },
  },
})

describe('getMakerClient', () => {
  it.each([undefined, '', '   '])(
    'rejects when no maker URL is configured (%j)',
    async (url) => {
      await expect(getMakerClient(stateWith(url))).rejects.toBeInstanceOf(
        MakerNotConfiguredError
      )
    }
  )

  it('uses the configured maker URL', async () => {
    const client = (await getMakerClient(
      stateWith('https://maker.example.com')
    )) as unknown as { config: { baseUrl: string } }
    expect(client.config.baseUrl).toBe('https://maker.example.com')
  })
})

// Health checks have their own timeout; a slow probe must not shorten a payment.
describe('node client', () => {
  it('uses a short timeout for probes and keeps the wallet client', async () => {
    const { RlnClient } = await import('@kaleidoswap/rln-sdk')
    const { getNodeHealthApiWrapper, getNodeApiWrapper } =
      await import('../client')
    const state = stateWith('https://health-test.example.com')
    const wallet = await getNodeApiWrapper(state)
    expect(RlnClient.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ nodeUrl: 'http://127.0.0.1:3001', timeout: 60 })
    )
    getNodeHealthApiWrapper(state)
    expect(RlnClient.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ nodeUrl: 'http://127.0.0.1:3001', timeout: 5 })
    )
    expect(await getNodeApiWrapper(state)).toBe(wallet)
  })

  it('sends the bearer token to the node and never to the maker', async () => {
    const { KaleidoClient } = await import('kaleido-sdk')
    const { RlnClient } = await import('@kaleidoswap/rln-sdk')
    const { getNodeApiWrapper } = await import('../client')
    const state = {
      nodeSettings: {
        data: {
          bearer_token: 'node-token',
          default_maker_url: 'https://token-test.example.com',
          node_url: 'https://node.example.com',
        },
      },
    }
    await getMakerClient(state)
    await getNodeApiWrapper(state)
    expect(RlnClient.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ apiKey: 'node-token' })
    )
    expect(
      JSON.stringify(vi.mocked(KaleidoClient.create).mock.calls)
    ).not.toContain('node-token')
  })
})
