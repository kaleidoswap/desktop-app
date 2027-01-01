import { expect, it } from 'vitest'

import { parseLsp, trustedLspUrl } from '../lsp'

const pubkey = `02${'a'.repeat(64)}`

it('takes a provider address only over a connection nobody can rewrite', () => {
  expect(trustedLspUrl('https://lsp.example//')).toBe('https://lsp.example')
  expect(trustedLspUrl('http://localhost:8000/')).toBe('http://localhost:8000')
  expect(trustedLspUrl('http://lsp.example/')).toBeNull()
  expect(trustedLspUrl('http://localhost.example/')).toBeNull()
  expect(trustedLspUrl('')).toBeNull()
})

it('accepts only a full node address', () => {
  expect(parseLsp(`${pubkey}@lsp.example:9735`)).toEqual({
    host: 'lsp.example',
    pubkey,
    uri: `${pubkey}@lsp.example:9735`,
  })
  for (const bad of [undefined, '', pubkey, '02aa@host:1', `${pubkey}@a@b:1`])
    expect(parseLsp(bad)).toBeNull()
})
