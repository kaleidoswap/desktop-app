import { createPortal } from 'react-dom'

import { useAppDispatch, useAppSelector } from '../../../app/store/hooks'
import { getModalPortalTarget } from '../../../helpers/modalPortal'
import { uiSliceActions, uiSliceSeletors } from '../../../slices/ui/ui.slice'

import { Content } from './Content'

export const LayoutModal = () => {
  const dispatch = useAppDispatch()
  const modal = useAppSelector(uiSliceSeletors.modal)

  const handleCloseModal = () => {
    dispatch(uiSliceActions.setModal({ type: 'none' }))
  }

  if (modal.type === 'none') return null

  return createPortal(
    <div
      className="absolute inset-0 bg-surface-base/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 pointer-events-auto"
      onClick={(event) => {
        if (event.target === event.currentTarget) handleCloseModal()
      }}
    >
      <div
        className="flex max-h-full min-h-0 w-full max-w-lg flex-col overflow-y-auto rounded-3xl border border-border-subtle/50 bg-surface-base
                   shadow-2xl shadow-black/20 custom-scrollbar"
      >
        <div className="px-8 py-8">
          <Content modal={modal} onClose={handleCloseModal} />
        </div>
      </div>
    </div>,
    getModalPortalTarget()
  )
}
