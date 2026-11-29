import { useQuery } from '@tanstack/react-query'
import { fetchHealth } from '../api/health'

/** The server's data source: leagues, season and which features exist. It only changes when the server restarts. */
export const useProvider = () => useQuery({ queryKey: ['health'], queryFn: fetchHealth, staleTime: Infinity })

/** The data source's name for the legal pages (with a default so the text is complete while loading). */
export const useProviderName = (): string => useProvider().data?.provider.name ?? 'football-data.org'
