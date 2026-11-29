import { useQuery } from '@tanstack/react-query'
import { fetchLeaderboard, type Period } from '../api/leaderboard'
import { useUser } from './useAuth'

export function useLeaderboard(period: Period) {
  const user = useUser()
  return useQuery({
    queryKey: ['leaderboard', period, user.data?.id ?? null],
    queryFn: () => fetchLeaderboard(period),
    // Wait until we know who is asking, so we do not load the board twice.
    enabled: !user.isPending,
    staleTime: 60_000, // our server caches the ranking for a minute
  })
}
