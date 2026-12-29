const OVERHEAD_VB = 11
const INPUT_VB = 58
const OUTPUT_VB = 43

interface Unspent {
  utxo?: { btc_amount?: number; colorable?: boolean }
}

/** Plain bitcoin coins, largest first. Coins that hold assets are left out. */
export function bitcoinCoins(unspents: Unspent[] | undefined): number[] {
  return (unspents ?? [])
    .filter((item) => item.utxo && !item.utxo.colorable)
    .map((item) => item.utxo?.btc_amount ?? 0)
    .filter((sats) => sats > 0)
    .sort((a, b) => b - a)
}

/**
 * What a payment of `amount` sats is likely to cost. The node picks the coins
 * itself, so this is an estimate and must be shown as one.
 */
export function estimateOnchainFee(
  coins: number[],
  amount: number,
  rate: number
): number {
  const fee = (inputs: number) =>
    Math.ceil(rate * (OVERHEAD_VB + INPUT_VB * inputs + OUTPUT_VB * 2))
  let total = 0
  for (let i = 0; i < coins.length; i++) {
    total += coins[i]
    if (total >= amount + fee(i + 1)) return fee(i + 1)
  }
  return fee(Math.max(1, coins.length))
}

/** The most that can be sent once the cost of spending every coin is paid. */
export function maxOnchainAmount(
  spendable: number,
  coins: number[],
  rate: number
): number {
  return Math.max(0, spendable - estimateOnchainFee(coins, spendable, rate))
}
