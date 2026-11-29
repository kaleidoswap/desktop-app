import { Button } from 'kaleido-ui'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { CREATE_NEW_CHANNEL_PATH } from '../../app/router/paths'

export function LspUnavailable({
  status,
  onRetry,
}: {
  status?: number
  onRetry: () => void
}) {
  const { t } = useTranslation()
  return (
    <div
      className="flex flex-col gap-3 rounded-xl border border-status-warning/40 bg-status-warning/10 p-4"
      role="alert"
    >
      <h3 className="text-body font-semibold text-content-primary">
        {t('ia.lspUnavailableTitle')}
      </h3>
      <p className="text-sm text-content-secondary">
        {t('ia.lspUnavailableBody', { status: status ?? 502 })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onRetry} size="sm" type="button" variant="surface">
          {t('ia.lspRetry')}
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link to={CREATE_NEW_CHANNEL_PATH}>{t('ia.openChannelManual')}</Link>
        </Button>
      </div>
    </div>
  )
}
