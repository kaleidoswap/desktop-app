import { cn, Icon } from 'kaleido-ui'
import { useTranslation } from 'react-i18next'

export type Route = 'lightning' | 'onchain'

export function RouteBadge({
  route,
  className,
}: {
  route: Route
  className?: string
}) {
  const { t } = useTranslation()
  const lightning = route === 'lightning'
  return (
    <span
      className={cn(
        'inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        lightning
          ? 'bg-network-lightning-chip text-network-lightning-text'
          : 'bg-surface-high text-content-primary',
        className
      )}
    >
      <Icon name={lightning ? 'bolt' : 'link'} size="sm" />
      {t(lightning ? 'ia.lightning' : 'ia.onchain')}
    </span>
  )
}
