import { openUrl } from '@tauri-apps/plugin-opener'
import { Button } from 'kaleido-ui'
import { ArrowUpRight } from 'lucide-react'
import { useState } from 'react'

import { useTr } from './hooks'

export function MosaikBridge({ network }: { network: string }) {
  const tr = useTr()
  const [failed, setFailed] = useState(false)
  // Set at build time. Builds without it do not show the preview.
  const url = import.meta.env.VITE_MOSAIK_PREVIEW_URL
  if (network !== 'signetcustom' || !url?.startsWith('https://')) {
    return null
  }

  async function openMarket(target: string) {
    try {
      await openUrl(target)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 lg:col-span-2">
      <Button
        onClick={() => void openMarket(url)}
        size="sm"
        type="button"
        variant="outline"
      >
        {tr('offers.openMosaik', 'Open Mosaik')}
        <ArrowUpRight aria-hidden size={15} />
      </Button>
      <p className="text-caption text-content-secondary">
        {tr(
          'offers.mosaikAccess',
          'The preview requires the beta VPN and uses a separate extension wallet.'
        )}
      </p>
      {failed && (
        <p className="text-caption text-status-warning" role="alert">
          {tr(
            'offers.mosaikOpenError',
            'Connect to the beta VPN and try opening Mosaik again.'
          )}
        </p>
      )}
    </div>
  )
}
