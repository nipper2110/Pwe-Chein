import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchFixtures, fetchLiveFixtures } from '../api/fixtures'
import type { Fixture } from '../types/fixture'
import { mayBeLiveSoon } from '../utils/fixtureStatus'
import { TIME_ZONE } from '../utils/timezone'

const LIVE_KEY = ['fixtures', 'live']

export function useFixtures(date: string) {
  return useQuery({
    queryKey: ['fixtures', date, TIME_ZONE],
    queryFn: () => fetchFixtures(date, TIME_ZONE),
    staleTime: 5 * 60_000, // our server caches for 1h, so no need to ask again quickly
    // While a match in this list is live (or should have started), refresh it too, so it keeps up with the live
    // list and a finished match does not stay "live". This only asks OUR server, which answers from its cache.
    refetchInterval: (query) => (query.state.data?.some((f) => mayBeLiveSoon(f, Date.now(), true)) ? 60_000 : false),
  })
}

/**
 * Polls live scores every 60s, but only while it matters:
 * - `soon`: a match is live or about to kick off, or
 * - the last answer still contained a live match that `relevant` accepts.
 * This protects our 100 requests/day.
 *
 * The Home page and the Dashboard both use this hook with the SAME query key, so they share one
 * request and one cache entry. `relevant` lets the Dashboard care only about followed teams.
 */
export function useLiveFixtures(soon: boolean, relevant: (match: Fixture) => boolean = () => true) {
  const queryClient = useQueryClient()
  const hasLive = (queryClient.getQueryData<Fixture[]>(LIVE_KEY) ?? []).some(relevant)

  return useQuery({
    queryKey: LIVE_KEY,
    queryFn: fetchLiveFixtures,
    enabled: soon || hasLive,
    refetchInterval: 60_000,
  })
}
