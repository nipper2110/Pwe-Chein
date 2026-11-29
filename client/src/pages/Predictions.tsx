import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import EmptyState from '../components/EmptyState'
import ErrorState from '../components/ErrorState'
import PageLayout from '../components/PageLayout'
import Pager from '../components/Pager'
import PredictionHistoryItem from '../components/PredictionHistoryItem'
import TableSkeleton from '../components/TableSkeleton'
import { usePageMeta } from '../hooks/usePageMeta'
import { usePredictionHistory } from '../hooks/usePredictions'
import { useProvider } from '../hooks/useProvider'

/** My predictions (behind a login). */
export default function Predictions() {
  const { t } = useTranslation()
  usePageMeta({ title: t('predictions.mine'), noindex: true })
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)
  const history = usePredictionHistory(page)
  const providerId = useProvider().data?.provider.id
  const data = history.data
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  return (
    <PageLayout>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">{t('predictions.mine')}</h1>
        <Link to="/leaderboard" className="text-sm text-pitch underline underline-offset-2 hover:no-underline">{t('leaderboard.title')}</Link>
      </div>

      {history.isPending && <TableSkeleton rows={6} />}
      {history.isError && <ErrorState error={history.error} onRetry={() => void history.refetch()} />}
      {data && data.total === 0 && <EmptyState text={t('predictions.empty')} />}
      {data && data.predictions.length > 0 && (
        <ul className="space-y-3">
          {data.predictions.map((p) => (
            <PredictionHistoryItem key={`${p.provider}-${p.matchId}`} prediction={p} linkable={p.provider === providerId} />
          ))}
        </ul>
      )}
      <Pager page={page} pages={pages} onChange={(next) => setParams(next === 1 ? {} : { page: String(next) })} />
    </PageLayout>
  )
}
