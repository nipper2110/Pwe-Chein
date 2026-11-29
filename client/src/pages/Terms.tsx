import { useTranslation } from 'react-i18next'
import LegalPage from '../components/LegalPage'
import { usePageMeta } from '../hooks/usePageMeta'
import { useProviderName } from '../hooks/useProvider'

export default function Terms() {
  const { t } = useTranslation()
  const provider = useProviderName()
  usePageMeta({ title: t('terms.title'), description: t('terms.metaDescription') })
  return (
    <LegalPage
      title={t('terms.title')}
      intro={t('terms.intro')}
      sections={[
        { title: t('terms.about.title'), paragraphs: [t('terms.about.body')] },
        { title: t('terms.data.title'), paragraphs: [t('terms.data.body', { provider })] },
        {
          title: t('terms.game.title'),
          paragraphs: [t('terms.game.free'), t('terms.game.play'), t('terms.game.points'), t('terms.game.score'), t('terms.game.ranking'), t('terms.game.timing')],
        },
        {
          title: t('terms.uncounted.title'),
          paragraphs: [t('terms.uncounted.intro')],
          items: [t('terms.uncounted.cancelled'), t('terms.uncounted.postponed'), t('terms.uncounted.noScore'), t('terms.uncounted.late')],
        },
        { title: t('terms.fairPlay.title'), paragraphs: [t('terms.fairPlay.names'), t('terms.fairPlay.cheating'), t('terms.fairPlay.action')] },
        { title: t('terms.use.title'), paragraphs: [t('terms.use.body')] },
        { title: t('terms.account.title'), paragraphs: [t('terms.account.body')] },
        { title: t('terms.changes.title'), paragraphs: [t('terms.changes.body')] },
      ]}
    />
  )
}
