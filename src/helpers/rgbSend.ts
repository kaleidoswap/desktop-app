import type {
  DecodeRGBInvoiceResponse,
  SendRgbRequest,
} from '@kaleidoswap/rln-sdk'

type RgbRecipient = SendRgbRequest['recipient_map'][string][number]

const DAY_SECS = 24 * 60 * 60
// The node refuses a transfer that could still complete this close to the
// invoice's own expiry.
const INVOICE_MARGIN_SECS = 10 * 60

/** When a transfer paying an invoice expires: a day, or sooner if the invoice does. */
export const transferExpiration = (
  invoiceExpiration?: number | null,
  now = Math.floor(Date.now() / 1000)
): number =>
  invoiceExpiration
    ? Math.min(now + DAY_SECS, invoiceExpiration - INVOICE_MARGIN_SECS)
    : now + DAY_SECS

/** The recipient an RGB invoice names, with what its proxy exchange needs. */
export const recipientFromInvoice = (
  invoice: DecodeRGBInvoiceResponse,
  amount: number
): RgbRecipient => ({
  assignment: { type: 'Fungible', value: amount } as RgbRecipient['assignment'],
  encryption: invoice.encryption,
  expiration_timestamp: invoice.expiration_timestamp,
  public_key: invoice.public_key,
  recipient_id: invoice.recipient_id,
  transport_endpoints: invoice.transport_endpoints,
})
