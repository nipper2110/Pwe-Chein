import { request } from './http'

export type Period = 'all' | 'month'

export interface LeaderboardRow {
  rank: number
  nickname: string
  points: number
  exact: number
  isMe: boolean
}

export interface Leaderboard {
  period: Period
  /** "2026-11" for the monthly board (a UTC month). */
  month: string | null
  total: number
  entries: LeaderboardRow[]
  /** The logged-in visitor's own row, also when it is outside the top 50. */
  me: LeaderboardRow | null
}

export const fetchLeaderboard = (period: Period): Promise<Leaderboard> => request<Leaderboard>(`/api/leaderboard?period=${period}`)
