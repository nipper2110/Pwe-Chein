import type { QueryClient } from '@tanstack/react-query'
import { ApiError } from '../api/http'

export const ME_KEY = ['me']

/** Forget the logged-in person and everything private about them that the browser still holds. */
export function signedOut(queryClient: QueryClient): void {
  queryClient.setQueryData(ME_KEY, null)
  // (The leaderboard marks which row is "you".)
  for (const key of ['favorites', 'predictions', 'nickname', 'leaderboard']) queryClient.removeQueries({ queryKey: [key] })
}

/** True for the answers that mean "you are not logged in (any more)". */
export const loginEnded = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 401 && (error.code === 'SESSION_EXPIRED' || error.code === 'NOT_LOGGED_IN')
