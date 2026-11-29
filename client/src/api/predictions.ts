import { request } from './http'
import type { Team } from '../types/fixture'

export type VoidReason = 'cancelled' | 'awarded' | 'postponed' | 'no_score' | 'unavailable' | 'late'

export interface Score {
  home: number
  away: number
}

export interface Prediction extends Score {
  matchId: number
  /** Match ids differ between data providers: only link to a match from the active one. */
  provider: string
  kickoff: string
  match: { competition: Team; home: Team; away: Team }
  status: 'pending' | 'scored' | 'void'
  voidReason: VoidReason | null
  result: Score | null
  /** The 90-minute score was not available, so `result` includes extra time. */
  includesExtraTime: boolean
  points: number | null
  exact: boolean
}

export interface PredictionHistory {
  predictions: Prediction[]
  page: number
  pageSize: number
  total: number
}

/** Waiting and recent predictions for match cards; `matchId` also includes that match, however old. */
export const fetchCardPredictions = async (matchId?: number): Promise<Prediction[]> =>
  (await request<{ predictions: Prediction[] }>(`/api/predictions/open${matchId ? `?matchId=${matchId}` : ''}`)).predictions

export const savePrediction = async ({ matchId, home, away }: Score & { matchId: number }): Promise<Prediction> =>
  (await request<{ prediction: Prediction }>(`/api/predictions/${matchId}`, { method: 'PUT', body: JSON.stringify({ home, away }) }))
    .prediction

export const fetchPredictionHistory = (page: number): Promise<PredictionHistory> =>
  request<PredictionHistory>(`/api/predictions/mine?page=${page}`)
