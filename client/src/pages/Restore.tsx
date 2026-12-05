import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/http'
import AuthPageShell from '../components/AuthPageShell'
import ErrorState from '../components/ErrorState'
import RestoreActions from '../components/RestoreActions'
import TableSkeleton from '../components/TableSkeleton'
import { useRestoreInfo } from '../hooks/useAccount'
import { useFormat } from '../hooks/useFormat'
import { usePageMeta } from '../hooks/usePageMeta'

/** Shown after logging in to an account that is waiting to be deleted. */
export default function Restore() {
  const { t } = useTranslation()
  const format = useFormat()
  usePageMeta({ title: t('restore.title'), noindex: true })
  const info = useRestoreInfo()
  const expired = info.error instanceof ApiError && info.error.status === 401
  const day = (value: string) => format.date(value, { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <AuthPageShell title={t('restore.title')}>
      {info.isPending && <TableSkeleton rows={3} />}
      {expired && (
        <div className="space-y-3 text-sm">
          <p className="text-slate-300">{t('restore.expired')}</p>
          <Link to="/login" className="text-pitch underline underline-offset-2 hover:no-underline">{t('auth.login')}</Link>
        </div>
      )}
      {info.isError && !expired && <ErrorState error={info.error} onRetry={() => void info.refetch()} />}
      {info.data && (
        <>
          <p className="text-sm text-slate-300">{t('restore.pending', { requested: day(info.data.requestedAt) })}</p>
          <p className="text-sm font-semibold">{t('restore.deadline', { date: `${day(info.data.purgeAt)} ${format.time(info.data.purgeAt)}` })}</p>
          <p className="text-sm text-slate-400">{t('restore.explain')}</p>
          <RestoreActions purgeAt={info.data.purgeAt} />
        </>
      )}
    </AuthPageShell>
  )
}
