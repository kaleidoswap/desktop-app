import bitcoinIcon from '../../assets/bitcoin-logo.svg'
import defaultRgbIcon from '../../assets/rgb-logo.svg'
import { useAssetIcon } from '../../helpers/utils'

export function AssetIcon({
  ticker,
  className = 'size-10 shrink-0 rounded-full object-contain',
}: {
  ticker: string
  className?: string
}) {
  const [src, setSrc] = useAssetIcon(ticker, defaultRgbIcon)
  return (
    <img
      alt=""
      className={className}
      onError={() => setSrc(defaultRgbIcon)}
      src={src}
    />
  )
}

export const BitcoinIcon = ({
  className = 'size-10 shrink-0',
}: {
  className?: string
}) => <img alt="" className={className} src={bitcoinIcon} />
