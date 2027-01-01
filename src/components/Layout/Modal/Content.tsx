import { BTC_ASSET_ID } from '../../../constants'
import { uiSliceSeletors } from '../../../slices/ui/ui.slice'

import { DepositModalContent } from './Deposit'
import { WithdrawModalContent } from './Withdraw'

interface Props {
  modal: Exclude<ReturnType<typeof uiSliceSeletors.modal>, 'none'>
  onClose: () => void
}
export const Content = (props: Props) => {
  switch (props.modal.type) {
    case 'deposit':
      return (
        <DepositModalContent
          initialAssetId={
            props.modal.newAsset
              ? undefined
              : (props.modal.assetId ?? BTC_ASSET_ID)
          }
          onClose={props.onClose}
        />
      )
    case 'withdraw':
      return (
        <WithdrawModalContent
          initialAssetId={props.modal.assetId}
          onClose={props.onClose}
        />
      )
  }
}
