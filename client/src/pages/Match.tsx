import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import ErrorState from '../components/ErrorState'
import EventsTimeline from '../components/EventsTimeline'
import LineupsView from '../components/LineupsView'
import MatchHeader from '../components/MatchHeader'
import PagePrediction from '../components/PagePrediction'
import MatchTabs from '../components/MatchTabs'
import { MATCH_TABS, type MatchTab } from '../utils/matchTabs'
import PageLayout from '../components/PageLayout'
import StatisticsBars from '../components/StatisticsBars'
import TableSkeleton from '../components/TableSkeleton'
import { useMatch } from '../hooks/useMatch'
import { usePageMeta } from '../hooks/usePageMeta'
import { useProvider } from '../hooks/useProvider'
import { ApiError } from '../api/http'
import NotFoundState from '../components/NotFoundState'

export default function Match() {
  const { t } = useTranslation()
  const { id } = useParams()
  const matchId = Number(id)
  if (!Number.isInteger(matchId) || matchId <= 0) return <MatchShell><ErrorState message={t('errors.INVALID_MATCH_ID')} onRetry={() => history.back()} /></MatchShell>
  return <MatchView matchId={matchId} />
}

function MatchShell({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()
  return (
    <PageLayout>
      <Link to="/" className="inline-block text-sm text-slate-400 hover:text-slate-200">← {t('match.backToAll')}</Link>
      {children}
    </PageLayout>
  )
}

function MatchView({ matchId }: { matchId: number }) {
  const { t } = useTranslation()
  const match = useMatch(matchId)
  const data = match.data
  // Only offer the tabs the data source can fill (the football-data.org free tier has none of them).
  const features = useProvider().data?.features
  const tabs = MATCH_TABS.filter((item) =>
    item.id === 'events' ? features?.events : item.id === 'lineups' ? features?.lineups : features?.statistics,
  )
  const notFound = match.error instanceof ApiError && match.error.status === 404
  usePageMeta({
    title: data
      ? t('match.versus', { home: data.teams.home.name, away: data.teams.away.name })
      : notFound
        ? t('notFound.matchTitle')
        : t('match.metaTitleFallback'),
    description: data
      ? t(tabs.length > 0 ? 'match.metaDescription' : 'match.metaDescriptionBasic', { home: data.teams.home.name, away: data.teams.away.name, league: data.league.name })
      : undefined,
    noindex: !data,
  })
  // The active tab lives in the URL (?tab=lineups), so each tab is linkable.
  const [params, setParams] = useSearchParams()
  const tab: MatchTab | undefined = (tabs.find((item) => item.id === params.get('tab')) ?? tabs[0])?.id
  const setTab = (next: MatchTab) => setParams(next === 'events' ? {} : { tab: next }, { replace: true })

  return (
    <MatchShell>
      {match.isPending && <TableSkeleton rows={8} />}
      {notFound && <NotFoundState title={t('notFound.matchTitle')} message={t('notFound.matchMessage')} />}
      {match.isError && !notFound && <ErrorState error={match.error} onRetry={() => void match.refetch()} />}
      {match.isSuccess && (
        <>
          <MatchHeader match={match.data} />
          <PagePrediction match={match.data} />
          {tab && (
            <>
              <MatchTabs tabs={tabs} active={tab} onChange={setTab} />
              <div id="match-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
                {tab === 'events' && <EventsTimeline match={match.data} />}
                {tab === 'lineups' && <LineupsView match={match.data} />}
                {tab === 'stats' && <StatisticsBars match={match.data} />}
              </div>
            </>
          )}
        </>
      )}
    </MatchShell>
  )
}
