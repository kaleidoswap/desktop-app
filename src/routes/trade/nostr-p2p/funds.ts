/**
 * Whether a wallet can cover a swap's reserve.
 * `null` is unknown (a missing part), never zero, and must not enable the action.
 */
export type FundsBlock = 'ok' | 'short' | 'unknown'

export function fundsBlock(
  reserveSat: number | null,
  availableSat: number | null
): FundsBlock {
  if (
    reserveSat === null ||
    availableSat === null ||
    !Number.isSafeInteger(reserveSat) ||
    reserveSat < 0 ||
    !Number.isSafeInteger(availableSat) ||
    availableSat < 0
  )
    return 'unknown'
  return availableSat < reserveSat ? 'short' : 'ok'
}
