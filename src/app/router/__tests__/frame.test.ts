import type { RouteObject } from 'react-router-dom'
import { expect, it } from 'vitest'

import { router } from '..'

it('opens every test network page inside the frame with the menu', () => {
  const p2p = router.routes
    .flatMap((route) => [route, ...((route.children ?? []) as RouteObject[])])
    .find((route) => route.path === '/p2p')
  const outside = p2p?.children?.filter((route) => route.path)
  const framed = p2p?.children?.find((route) => route.children)?.children
  expect(outside).toEqual([])
  expect(framed?.map((route) => route.path)).toEqual(
    expect.arrayContaining(['home', 'swap', 'maker', 'trade', 'wallet'])
  )
})
