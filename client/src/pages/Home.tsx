import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import DatePicker from '../components/DatePicker'
import EmptyState from '../components/EmptyState'
import { setStaleScope } from '../api/staleStore'
import ErrorState from '../components/ErrorState'
import LeagueSection from '../components/LeagueSection'
import MatchListSkeleton from '../components/MatchListSkeleton'
import SeasonBadge from '../components/SeasonBadge'
import { useProvider } from '../hooks/useProvider'
import PageLayout from '../components/PageLayout'
import { useFixtures, useLiveFixtures } from '../hooks/useFixtures'
import { useNow } from '../hooks/useNow'
import { usePageMeta } from '../hooks/usePageMeta'
import type { Fixture } from '../types/fixture'
import { toISODate } from '../utils/dates'
import { mayBeLiveSoon } from '../utils/fixtureStatus'
import { splitLive } from '../utils/liveMatches'

/** Groups matches by league, in the order the server lists the leagues. */
function groupByLeague(fixtures: Fixture[], order: number[]): { league: Fixture['league']; matches: Fixture[] }[] {
  const groups = new Map<number, { league: Fixture['league']; matches: Fixture[] }>()
  for (const f of fixtures) {
    const group = groups.get(f.league.id) ?? { league: f.league, matches: [] }
    group.matches.push(f)
    groups.set(f.league.id, group)
  }
  return [...groups.values()]
    .sort((a, b) => order.indexOf(a.league.id) - order.indexOf(b.league.id))
    .map((g) => ({ ...g, matches: g.matches.sort((a, b) => a.fixture.date.localeCompare(b.fixture.date)) }))
}

export default function Home() {
  const { t } = useTranslation()
  usePageMeta({ title: t('home.metaTitle'), description: t('home.metaDescription') })
  const [date, setDate] = useState(() => toISODate(new Date()))
  const now = useNow(60_000)
  const isToday = date === toISODate(new Date(now))

  const day = useFixtures(date)
  const provider = useProvider().data
  const delayed = provider?.features.delayedScores ?? false

  // Only poll live scores when it can actually matter (saves our 100 requests/day).
  const soon = isToday && (day.data ?? []).some((f) => mayBeLiveSoon(f, now, delayed))
  const live = useLiveFixtures(soon)
  // Only today has a "Live now" section. Both sections come from one split, so they can never disagree.
  const { live: liveMatches, rest } = useMemo(
    () => (isToday ? splitLive(day.data ?? [], live.data ?? []) : { live: [], rest: day.data ?? [] }),
    [isToday, day.data, live.data],
  )
  const groups = useMemo(() => groupByLeague(rest, provider?.leagues.map((l) => l.id) ?? []), [rest, provider])

  return (
    <PageLayout>
      <h1 className="sr-only">{t('home.heading')}</h1>
      {provider && (
        <p className="flex items-center gap-2 text-xs text-slate-400">
          {provider.season !== null ? (
            <>
              <SeasonBadge /> {t('home.seasonNote')}
            </>
          ) : (
            delayed && t('home.delayedNote')
          )}
        </p>
      )}

      <DatePicker value={date} now={now} onChange={(next) => {
          // Day lists of other days stay in the cache, so only the day being shown may trigger the "saved data" note.
          setStaleScope((url) => !url.startsWith('/api/fixtures?date=') || url.includes(`date=${next}&`))
          setDate(next)
        }} />

      {day.isPending && <MatchListSkeleton />}
      {day.isError && <ErrorState error={day.error} onRetry={() => void day.refetch()} />}

      {day.isSuccess && (
        <>
          {liveMatches.length > 0 && <LeagueSection title={`🔴 ${t('live.now')}`} matches={liveMatches} />}
          {groups.length === 0 && liveMatches.length === 0 && (
            <EmptyState text={t('home.noMatches')} />
          )}
          {groups.map((g) => (
            <LeagueSection key={g.league.id} title={g.league.name} logo={g.league.logo} matches={g.matches} />
          ))}
        </>
      )}
    </PageLayout>
  )
}
