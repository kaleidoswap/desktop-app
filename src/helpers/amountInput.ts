import { getNumberLocale } from './number'

const separators = (locale: string) => {
  const parts = new Intl.NumberFormat(locale, {
    useGrouping: true,
  }).formatToParts(1234567.5)
  return {
    decimal: parts.find((part) => part.type === 'decimal')?.value ?? '.',
    group: parts.find((part) => part.type === 'group')?.value ?? ',',
  }
}

/** Shows a plain number string ("1234.5") the way the user's language writes it. */
export function formatAmountInput(
  value: string,
  locale = getNumberLocale()
): string {
  if (!value) return ''
  const { decimal, group } = separators(locale)
  const [whole, decimals] = value.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, group)
  return decimals === undefined ? grouped : `${grouped}${decimal}${decimals}`
}

/**
 * Reads what was typed into a field that shows `formatAmountInput(previous)`,
 * as a plain number string. Returns `previous` when it is not a number.
 */
export function parseAmountInput(
  raw: string,
  previous: string,
  precision: number,
  locale = getNumberLocale()
): string {
  const { decimal, group } = separators(locale)
  const shown = formatAmountInput(previous, locale)
  // A separator typed at the end always means decimals, whichever key it was.
  const typedSeparator =
    raw.length === shown.length + 1 &&
    raw.startsWith(shown) &&
    /[.,]$/.test(raw)
  const text = typedSeparator ? `${shown}${decimal}` : raw
  const plain = text
    .split(group)
    .join('')
    .replace(/[\s\u00a0\u202f]/g, '')
    .replace(decimal, '.')
  if (!/^\d*\.?\d*$/.test(plain)) return previous
  const [whole, decimals] = plain.split('.')
  if (decimals === undefined) return whole
  if (precision === 0) return whole
  return `${whole || '0'}.${decimals.slice(0, precision)}`
}
