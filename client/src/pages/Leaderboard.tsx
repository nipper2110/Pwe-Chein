import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import type { Period } from '../api/leaderboard'
import EmptyState from '../components/EmptyState'
import ErrorState from '../components/ErrorState'
import LeaderboardTable from '../components/LeaderboardTable'
import PageLayout from '../components/PageLayout'
import PointsRules from '../components/PointsRules'
import TableSkeleton from '../components/TableSkeleton'
import { useUser } from '../hooks/useAuth'
import { useFormat } from '../hooks/useFormat'
import { useLeaderboard } from '../hooks/useLeaderboard'
import { usePageMeta } from '../hooks/usePageMeta'

const TABS = [
  { period: 'all', to: '/leaderboard', label: 'leaderboard.allTime' },
  { period: 'month', to: '/leaderboard?period=month', label: 'leaderboard.thisMonth' },
] as const

export default function Leaderboard() {
  const { t } = useTranslation()
  const format = useFormat()
  const user = useUser()
  const [params] = useSearchParams()
  const period: Period = params.get('period') === 'month' ? 'month' : 'all'
  const board = useLeaderboard(period)
  usePageMeta({ title: t('leaderboard.title'), description: t('leaderboard.metaDescription') })

  const data = board.data
  // The visitor's row is listed separately only when it is not among the rows shown.
  const mineBelow = data?.me && !data.entries.some((r) => r.isMe) ? data.me : null
  const link = 'text-pitch underline underline-offset-2 hover:no-underline'

  return (
    <PageLayout>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">{t('leaderboard.title')}</h1>
        {user.data && <Link to="/predictions" className={`text-sm ${link}`}>{t('predictions.mine')}</Link>}
      </div>

      <nav aria-label={t('leaderboard.period')} className="flex gap-2">
        {TABS.map((tab) => (
          <Link key={tab.period} to={tab.to} replace aria-current={period === tab.period ? 'page' : undefined}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              period === tab.period ? 'bg-pitch text-on-pitch' : 'bg-surface text-slate-300 hover:bg-slate-800'
            }`}>
            {t(tab.label)}
          </Link>
        ))}
      </nav>

      {data?.month && (
        <p className="text-xs text-slate-400">
          {t('leaderboard.monthNote', { month: format.date(`${data.month}-15T12:00:00Z`, { month: 'long', year: 'numeric' }) })}
        </p>
      )}

      {board.isPending && <TableSkeleton rows={8} />}
      {board.isError && <ErrorState error={board.error} onRetry={() => void board.refetch()} />}
      {data && data.entries.length === 0 && <EmptyState text={t('leaderboard.empty')} />}
      {data && data.entries.length > 0 && <LeaderboardTable rows={data.entries} extra={mineBelow} />}

      {data && data.entries.length > 0 && user.data && !data.me && <p className="text-sm text-slate-400">{t('leaderboard.notRanked')}</p>}
      {user.isSuccess && !user.data && (
        <p className="text-sm">
          <Link to="/login" state={{ from: '/leaderboard' }} className={link}>{t('predictions.loginToPredict')}</Link>
        </p>
      )}

      <PointsRules />
    </PageLayout>
  )
}
