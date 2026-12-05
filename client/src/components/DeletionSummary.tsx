import { useTranslation } from 'react-i18next'

/** What deleting the account removes. */
export default function DeletionSummary() {
  const { t } = useTranslation()
  return (
    <div className="space-y-1 text-sm text-slate-300">
      <p>{t('account.delete.what')}</p>
      <ul className="list-disc space-y-1 ps-5 marker:text-slate-500">
        <li>{t('account.delete.profile')}</li>
        <li>{t('account.delete.teams')}</li>
        <li>{t('account.delete.nickname')}</li>
        <li>{t('account.delete.predictions')}</li>
      </ul>
    </div>
  )
}
