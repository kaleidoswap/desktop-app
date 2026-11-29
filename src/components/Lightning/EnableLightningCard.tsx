import { Button, Card, CardDescription, CardHeader } from 'kaleido-ui'
import { Zap } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { WALLET_SETUP_PATH } from '../../app/router/paths'

/** One card, used on Home and Lightning, when no node is connected. */
export function EnableLightningCard() {
  const { t } = useTranslation()
  return (
    <Card
      aria-labelledby="enable-lightning-title"
      className="w-full"
      role="region"
    >
      <CardHeader>
        <h2
          className="flex items-center gap-2 text-subhead font-bold"
          id="enable-lightning-title"
        >
          <Zap aria-hidden size={18} />
          {t('ia.enableLightning')}
        </h2>
        <CardDescription>{t('ia.enableLightningBody')}</CardDescription>
      </CardHeader>
      <div className="px-6 pb-6">
        <Button asChild>
          <Link to={`${WALLET_SETUP_PATH}?node=choose`}>
            {t('ia.enableLightningAction')}
          </Link>
        </Button>
      </div>
    </Card>
  )
}
