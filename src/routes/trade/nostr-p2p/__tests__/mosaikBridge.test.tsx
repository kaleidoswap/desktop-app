import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const opener = vi.hoisted(() => ({
  openUrl: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@tauri-apps/plugin-opener', () => opener)
import { MosaikBridge } from '../market/MosaikBridge'

const PREVIEW = 'https://preview.example/'

beforeEach(() => {
  vi.stubEnv('VITE_MOSAIK_PREVIEW_URL', PREVIEW)
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})
describe('private Mosaik handoff', () => {
  it('does not send other networks to the Signet preview', () => {
    render(<MosaikBridge network="bitcoin" />)
    expect(screen.queryByRole('button', { name: 'Open Mosaik' })).toBeNull()
    expect(opener.openUrl).not.toHaveBeenCalled()
  })
  it.each(['', 'http://preview.example/'])(
    'is hidden when the build has no https preview (%j)',
    (url) => {
      vi.stubEnv('VITE_MOSAIK_PREVIEW_URL', url)
      render(<MosaikBridge network="signetcustom" />)
      expect(screen.queryByRole('button', { name: 'Open Mosaik' })).toBeNull()
    }
  )
  it('opens only the configured origin on an explicit click, with no wallet information', () => {
    render(<MosaikBridge network="signetcustom" />)
    expect(opener.openUrl).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Open Mosaik' }))
    expect(opener.openUrl).toHaveBeenCalledWith(PREVIEW)
    expect(screen.getByText(/separate extension wallet/i)).toBeTruthy()
  })
  it('shows an actionable failure if the browser cannot open', async () => {
    opener.openUrl.mockRejectedValueOnce(new Error('blocked'))
    render(<MosaikBridge network="signetcustom" />)
    fireEvent.click(screen.getByRole('button', { name: 'Open Mosaik' }))
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('beta VPN')
    )
  })
})
