import { request } from './http'

export interface LeagueInfo {
  id: number
  name: string
  logo: string
}

/** What our server tells us about its football data source. */
export interface HealthResponse {
  ok: boolean
  /** A fixed season year when the data plan is limited to old seasons; null = current season. */
  season: number | null
  provider: { id: string; name: string; url: string }
  /** The competitions on offer, in display order. Their ids belong to the data provider. */
  leagues: LeagueInfo[]
  /** What the data source can deliver. The UI hides the rest. */
  features: { events: boolean; lineups: boolean; statistics: boolean; delayedScores: boolean }
}

// The frontend only talks to OUR backend, never to a football data provider.
export const fetchHealth = (): Promise<HealthResponse> => request<HealthResponse>('/api/health')
