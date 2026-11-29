import { useTranslation } from 'react-i18next'
import { Navigate, useParams } from 'react-router-dom'
import EmptyState from '../components/EmptyState'
import ErrorState from '../components/ErrorState'
import LeagueLogo from '../components/LeagueLogo'
import LeagueSwitcher from '../components/LeagueSwitcher'
import SeasonBadge from '../components/SeasonBadge'
import PageLayout from '../components/PageLayout'
import StandingsTable from '../components/StandingsTable'
import TableSkeleton from '../components/TableSkeleton'
import TopScorersList from '../components/TopScorersList'
import { useStandings, useTopScorers } from '../hooks/useLeague'
import { usePageMeta } from '../hooks/usePageMeta'
import { useProvider } from '../hooks/useProvider'
import type { LeagueInfo } from '../api/health'

export default function League() {
  const { id } = useParams()
  const provider = useProvider()
  // The list of leagues comes from the server, so wait for it before deciding whether this id exists.
  if (!provider.data) {
    return (
      <PageLayout>
        {provider.isError ? <ErrorState error={provider.error} onRetry={() => void provider.refetch()} /> : <TableSkeleton rows={8} />}
      </PageLayout>
    )
  }
  const league = provider.data.leagues.find((l) => l.id === Number(id))
  if (!league) return <Navigate to="/league" replace />
  return <LeagueView key={league.id} league={league} leagues={provider.data.leagues} />
}

function LeagueView({ league, leagues }: { league: LeagueInfo; leagues: LeagueInfo[] }) {
  const { t } = useTranslation()
  const standings = useStandings(league.id)
  const scorers = useTopScorers(league.id)
  usePageMeta({
    title: t('league.metaTitle', { name: league.name }),
    description: t('league.metaDescription', { name: league.name }),
  })

  return (
    <PageLayout>
      <LeagueSwitcher leagues={leagues} activeId={league.id} />

      <div className="flex items-center gap-3">
        <LeagueLogo src={league.logo} size="lg" />
        <h1 className="text-xl font-bold">{league.name}</h1>
        <SeasonBadge />
      </div>

      <section aria-labelledby="standings-title" className="space-y-2">
        <h2 id="standings-title" className="font-semibold">{t('league.standings')}</h2>
        {standings.isPending && <TableSkeleton />}
        {standings.isError && <ErrorState error={standings.error} onRetry={() => void standings.refetch()} />}
        {standings.isSuccess && standings.data.length === 0 && <EmptyState text={t('league.noStandings')} />}
        {standings.isSuccess &&
          standings.data.map((group, i) => (
            <div key={group[0]?.group ?? i} className="space-y-1">
              {standings.data.length > 1 && <h3 className="text-xs text-slate-400">{group[0]?.group}</h3>}
              <StandingsTable rows={group} />
            </div>
          ))}
      </section>

      {/* Hidden completely when the data source has no scorers for this league (or its plan does not include them). */}
      {!(scorers.isSuccess && scorers.data.length === 0) && (
        <section aria-labelledby="scorers-title" className="space-y-2">
          <h2 id="scorers-title" className="font-semibold">{t('league.topScorers')}</h2>
          {scorers.isPending && <TableSkeleton rows={6} />}
          {scorers.isError && <ErrorState error={scorers.error} onRetry={() => void scorers.refetch()} />}
          {scorers.isSuccess && <TopScorersList scorers={scorers.data} />}
        </section>
      )}
    </PageLayout>
  )
}
