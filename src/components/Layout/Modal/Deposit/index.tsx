import { useState } from 'react'

import { Step1 } from './Step1'
import { Step2 } from './Step2'

interface DepositModalContentProps {
  /** `undefined` opens an invoice for an asset the wallet does not know yet. */
  initialAssetId: string | undefined
  onClose: () => void
}

export const DepositModalContent = ({
  initialAssetId,
  onClose,
}: DepositModalContentProps) => {
  const [assetId, setAssetId] = useState(initialAssetId)
  const [picking, setPicking] = useState(false)

  return picking ? (
    <Step1
      onClose={onClose}
      onNext={(next) => {
        setAssetId(next)
        setPicking(false)
      }}
    />
  ) : (
    <Step2
      assetId={assetId}
      key={assetId ?? 'new'}
      onClose={onClose}
      onPickAsset={() => setPicking(true)}
    />
  )
}
