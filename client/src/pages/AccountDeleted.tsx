import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'
import AuthPageShell from '../components/AuthPageShell'
import type { Farewell } from '../hooks/useAccount'
import { useFormat } from '../hooks/useFormat'
import { usePageMeta } from '../hooks/usePageMeta'

/** The confirmation after asking for deletion. */
export default function AccountDeleted() {
  const { t } = useTranslation()
  const format = useFormat()
  const farewell = useLocation().state as Farewell | null
  const scheduled = farewell?.purgeAt
  const title = farewell && !scheduled ? t('deleted.titleNow') : t('deleted.title')
  usePageMeta({ title, noindex: true })
  const link = 'text-pitch underline underline-offset-2 hover:no-underline'

  return (
    <AuthPageShell title={title}>
      <div role="status" className="space-y-3 text-sm text-slate-300">
        {scheduled ? (
          <>
            <p>{t('deleted.scheduled', { date: format.date(scheduled, { day: 'numeric', month: 'long', year: 'numeric' }) })}</p>
            <p>{t('deleted.restoreHint')}</p>
          </>
        ) : (
          <p>{farewell ? t('deleted.now') : t('deleted.generic')}</p>
        )}
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <Link to="/" className={link}>{t('deleted.home')}</Link>
        {scheduled && <Link to="/login" className={link}>{t('auth.login')}</Link>}
      </p>
    </AuthPageShell>
  )
}
