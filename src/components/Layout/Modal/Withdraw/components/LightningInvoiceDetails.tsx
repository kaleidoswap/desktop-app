import { useTranslation } from 'react-i18next'

import { LightningInvoiceDetailsProps } from '../types'

import { DetailRow, shorten } from './DetailRow'

const LightningInvoiceDetails = ({
  decodedInvoice,
}: LightningInvoiceDetailsProps) => {
  const { t } = useTranslation()
  const expires = decodedInvoice.timestamp
    ? (decodedInvoice.timestamp + (decodedInvoice.expiry_sec || 3600)) * 1000
    : null

  return (
    <>
      {decodedInvoice.asset_id && (
        <DetailRow label={t('sendView.assetId')}>
          <span className="font-mono text-xs">
            {shorten(decodedInvoice.asset_id)}
          </span>
        </DetailRow>
      )}
      {!!decodedInvoice.asset_id && !!decodedInvoice.amt_msat && (
        <DetailRow label={t('sendView.carrier')}>
          {(decodedInvoice.amt_msat / 1000).toLocaleString()} sats
        </DetailRow>
      )}
      {expires && (
        <DetailRow label={t('sendView.expires')}>
          {new Date(expires).toLocaleString()}
        </DetailRow>
      )}
      {decodedInvoice.payee_pubkey && (
        <DetailRow label={t('sendView.payee')}>
          <span className="font-mono text-xs">
            {shorten(decodedInvoice.payee_pubkey)}
          </span>
        </DetailRow>
      )}
      {decodedInvoice.payment_hash && (
        <DetailRow label={t('withdrawModal.sent.paymentHash')}>
          <span className="font-mono text-xs">
            {shorten(decodedInvoice.payment_hash)}
          </span>
        </DetailRow>
      )}
    </>
  )
}

export { LightningInvoiceDetails }
