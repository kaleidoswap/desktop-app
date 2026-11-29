import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { MAINNET_WALLET_PATH, P2P_BALANCE_PATH } from '../../app/router/paths'
import { saveNetwork } from '../trade/nostr-p2p/wallets'

import { rememberProfile } from './navigation'

/** First launch when the build channel is not known: pick Mutinynet or mainnet. */
export function NetworkChoice() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <section className="mx-auto flex min-h-[24rem] w-full max-w-lg flex-col justify-center gap-4 px-6 py-16">
      <h1 className="text-2xl font-semibold text-content-primary">
        {t('p2pUx.chooseTitle', { defaultValue: 'Choose a network' })}
      </h1>
      <p className="text-sm text-content-secondary">
        {t('p2pUx.chooseBody', {
          defaultValue:
            'Mutinynet is a test network: its coins have no value. Bitcoin Mainnet uses real bitcoin.',
        })}
      </p>
      <div className="flex flex-col gap-2">
        <button
          className="rounded-xl bg-primary px-4 py-3 text-left font-semibold text-primary-foreground"
          onClick={() => {
            saveNetwork('SignetCustom')
            rememberProfile('test')
            navigate(P2P_BALANCE_PATH)
          }}
          type="button"
        >
          {t('p2pUx.chooseMutinynet', { defaultValue: 'Use Mutinynet' })}
        </button>
        <button
          className="rounded-xl bg-surface-raised px-4 py-3 text-left font-medium text-content-primary"
          onClick={() => {
            rememberProfile('mainnet')
            navigate(MAINNET_WALLET_PATH)
          }}
          type="button"
        >
          {t('p2pUx.chooseMainnet', { defaultValue: 'Use Bitcoin Mainnet' })}
        </button>
      </div>
    </section>
  )
}
