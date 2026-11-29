/**
 * The deposit toast must not fire for history that was already on the node
 * when this account was opened, including the empty snapshot before the first
 * list arrives and the previous account's baseline after a profile switch.
 */
export function depositWatchStep(input: {
  account: string | undefined
  watchedAccount: string | undefined
  baseline: number | undefined
  dataReady: boolean
  highestHeight: number | undefined
}): {
  account: string | undefined
  baseline: number | undefined
  notify: boolean
} {
  if (input.account !== input.watchedAccount) {
    return { account: input.account, baseline: undefined, notify: false }
  }
  if (!input.dataReady) {
    return {
      account: input.account,
      baseline: input.baseline,
      notify: false,
    }
  }
  const height = input.highestHeight ?? 0
  if (input.baseline === undefined) {
    return { account: input.account, baseline: height, notify: false }
  }
  if (height > input.baseline) {
    return { account: input.account, baseline: height, notify: true }
  }
  return {
    account: input.account,
    baseline: input.baseline,
    notify: false,
  }
}
