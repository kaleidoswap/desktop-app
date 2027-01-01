import { useTranslation } from 'react-i18next'

import { RGBInvoiceDetailsProps } from '../types'

import { DetailRow, shorten } from './DetailRow'

const RGBInvoiceDetails = ({ decodedRgbInvoice }: RGBInvoiceDetailsProps) => {
  const { t } = useTranslation()

  return (
    <>
      {decodedRgbInvoice.asset_id && (
        <DetailRow label={t('sendView.assetId')}>
          <span className="font-mono text-xs">
            {shorten(decodedRgbInvoice.asset_id)}
          </span>
        </DetailRow>
      )}
      {decodedRgbInvoice.recipient_id && (
        <DetailRow label={t('sendView.payee')}>
          <span className="font-mono text-xs">
            {shorten(decodedRgbInvoice.recipient_id)}
          </span>
        </DetailRow>
      )}
      {!!decodedRgbInvoice.expiration_timestamp && (
        <DetailRow label={t('sendView.expires')}>
          {new Date(
            decodedRgbInvoice.expiration_timestamp * 1000
          ).toLocaleString()}
        </DetailRow>
      )}
    </>
  )
}

export { RGBInvoiceDetails }
