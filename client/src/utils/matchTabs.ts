export const MATCH_TABS = [
  { id: 'events', label: 'match.tabEvents' },
  { id: 'lineups', label: 'match.tabLineups' },
  { id: 'stats', label: 'match.tabStats' },
] as const

export type MatchTab = (typeof MATCH_TABS)[number]['id']
export type MatchTabInfo = (typeof MATCH_TABS)[number]
