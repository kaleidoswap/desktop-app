import type {
  DecodeLNInvoiceResponse as DecodeInvoiceResponse,
  DecodeRGBInvoiceResponse,
} from '@kaleidoswap/rln-sdk'

// Use the same enum values as in nodeApi.slice.ts
export enum HTLCStatus {
  Pending = 'Pending',
  Succeeded = 'Succeeded',
  Failed = 'Failed',
}

// Form field interface
export interface Fields {
  address: string
  amount: number | string | null // Allow null for zero-amount invoices
  fee_rate: string
  asset_id: string
  network: 'on-chain' | 'lightning'
  decodedInvoice?: DecodeInvoiceResponse | null
  donation?: boolean // Whether this is a gift/donation transfer (RGB only)
  witness_amount_sat?: number // Bitcoin amount (in sats) for witness recipients
}

// Fee estimation interface
export interface FeeEstimations {
  fast: number
  normal: number
  slow: number
}

// Address type enum
export type AddressType =
  'unknown' | 'bitcoin' | 'lightning' | 'lightning-address' | 'rgb' | 'invalid'

// Payment status type
export type PaymentStatus = HTLCStatus | 'Expired' | null

// Asset option interface
export interface AssetOption {
  label: string
  value: string
}

export interface ValidationMessage {
  type: 'error' | 'warning' | 'info'
  message: string
}

// Fee rate option interface
export interface FeeRateOption {
  label: string
  rate: number
  value: string
}

// LightningInvoiceDetails component props
export interface LightningInvoiceDetailsProps {
  decodedInvoice: DecodeInvoiceResponse
}

// RGBInvoiceDetails component props
export interface RGBInvoiceDetailsProps {
  decodedRgbInvoice: DecodeRGBInvoiceResponse
}

// PaymentStatus component props
export interface PaymentStatusProps {
  paymentStatus: PaymentStatus
  isPollingStatus: boolean
}

// ConfirmationModal component props
export interface ConfirmationModalProps {
  pendingData: Fields | null
  availableAssets: AssetOption[]
  bitcoinUnit: string
  feeRates: FeeRateOption[]
  customFee: number
  assets: any
  isConfirming: boolean
  onCancel: () => void
  onConfirm: () => void
  validationMessage?: ValidationMessage | null
  paymentStatus?: PaymentStatus
  isPollingStatus?: boolean
  paymentHash?: string | null
}

// WithdrawForm component props
export interface WithdrawFormProps {
  form: any
  addressType: AddressType
  validationMessage: ValidationMessage | null
  clearValidationError: () => void
  isDecodingInvoice: boolean
  showAssetDropdown: boolean
  decodedInvoice: DecodeInvoiceResponse | null
  decodedRgbInvoice: DecodeRGBInvoiceResponse | null
  maxAssetCapacities: Record<string, number>
  assetId: string
  assetBalance: number
  bitcoinUnit: string
  availableAssets: AssetOption[]
  feeRates: FeeRateOption[]
  feeRate: string
  customFee: number
  paymentStatus: PaymentStatus
  isPollingStatus: boolean
  assets: any
  handleInvoiceChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  handlePasteFromClipboard: () => void
  setShowAssetDropdown: (show: boolean) => void
  setValue: (name: string, value: any) => void
  fetchAssetBalance: (
    assetId: string,
    mode?: 'spendable' | 'offchain_outbound'
  ) => Promise<number>
  getMinAmount: () => number
  getMinAmountMessage: () => string
  setCustomFee: (value: number) => void
  onSubmit: (data: Fields) => void
}
