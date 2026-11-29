import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchCardPredictions, fetchPredictionHistory, savePrediction, type Prediction } from '../api/predictions'
import { useUser } from './useAuth'

// The user's id is part of every key, so one account's predictions can never show up for another.
const cardsKey = (userId: string | undefined) => ['predictions', userId, 'cards']

const byMatchId = (rows: Prediction[]) => new Map(rows.map((p) => [p.matchId, p]))

/** All the predictions match cards need. Every card shares this ONE request. Does nothing while logged out. */
export function useCardPredictions() {
  const user = useUser()
  return useQuery({
    queryKey: cardsKey(user.data?.id),
    queryFn: () => fetchCardPredictions(),
    enabled: Boolean(user.data),
    staleTime: 60_000,
    select: byMatchId,
  })
}

/** For a match page: also finds a prediction that is too old to be among the cards' ones. */
export function useMatchPredictions(matchId: number) {
  const user = useUser()
  return useQuery({
    queryKey: ['predictions', user.data?.id, 'match', matchId],
    queryFn: () => fetchCardPredictions(matchId),
    enabled: Boolean(user.data),
    staleTime: 60_000,
    select: byMatchId,
  })
}

export function useSavePrediction() {
  const queryClient = useQueryClient()
  const user = useUser()
  return useMutation({
    mutationFn: savePrediction,
    onSuccess: (saved) => {
      // Show the new prediction at once on every list, then let the history reload.
      queryClient.setQueriesData<Prediction[]>({ queryKey: ['predictions', user.data?.id] }, (old) =>
        Array.isArray(old) ? [...old.filter((p) => p.matchId !== saved.matchId), saved] : old,
      )
      void queryClient.invalidateQueries({ queryKey: ['predictions', user.data?.id, 'history'] })
      void queryClient.invalidateQueries({ queryKey: ['nickname'] }) // the first prediction creates a nickname
    },
  })
}

export function usePredictionHistory(page: number) {
  const user = useUser()
  return useQuery({
    queryKey: ['predictions', user.data?.id, 'history', page],
    queryFn: () => fetchPredictionHistory(page),
    enabled: Boolean(user.data),
  })
}
