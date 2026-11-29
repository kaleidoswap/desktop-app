function statusOf(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  const status = (error as { status?: unknown }).status
  if (typeof status === 'number') return status
  if (typeof status === 'string' && /^\d+$/.test(status)) return Number(status)
  const nested = (error as { error?: { status?: unknown } }).error
  if (nested && typeof nested === 'object') return statusOf(nested)
  return undefined
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  if (!error || typeof error !== 'object') return String(error ?? '')
  const data = (error as { data?: unknown }).data
  if (typeof data === 'string') return data
  if (data && typeof data === 'object' && 'error' in data) {
    const inner = (data as { error?: unknown }).error
    if (typeof inner === 'string') return inner
  }
  if (
    'error' in error &&
    typeof (error as { error?: unknown }).error === 'string'
  )
    return (error as { error: string }).error
  if (
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string'
  )
    return (error as { message: string }).message
  return ''
}

/** HTTP 5xx and transport failures mean the provider is down, not that the form is wrong. */
export function lspIsUnavailable(error: unknown): boolean {
  const status = statusOf(error)
  if (status != null && status >= 500) return true
  const message = messageOf(error).toLowerCase()
  return (
    message.includes('502') ||
    message.includes('bad gateway') ||
    message.includes('failed to fetch') ||
    message.includes('network error') ||
    message.includes('unavailable')
  )
}

export function lspStatus(error: unknown): number | undefined {
  return statusOf(error)
}
