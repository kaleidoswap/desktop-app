import type { ReactNode } from 'react'

export const DetailRow = ({
  label,
  children,
  strong,
}: {
  label: string
  children: ReactNode
  strong?: boolean
}) => (
  <div
    className={`flex items-baseline justify-between gap-4 ${strong ? 'text-base font-bold' : 'text-sm'}`}
  >
    <dt className={strong ? 'text-content-primary' : 'text-content-secondary'}>
      {label}
    </dt>
    <dd className="min-w-0 break-words text-right tabular-nums text-content-primary">
      {children}
    </dd>
  </div>
)

export const shorten = (value: string, edge = 10) =>
  value.length > edge * 2 + 1
    ? `${value.slice(0, edge)}…${value.slice(-edge)}`
    : value
