import { Navigate } from 'react-router-dom'
import { useProvider } from '../hooks/useProvider'
import ErrorState from './ErrorState'
import PageLayout from './PageLayout'
import TableSkeleton from './TableSkeleton'

/** "/league" goes to the first league the data source offers (we only know which after asking the server). */
export default function LeagueRedirect() {
  const provider = useProvider()
  const first = provider.data?.leagues[0]
  if (first) return <Navigate to={`/league/${first.id}`} replace />
  return (
    <PageLayout>
      {provider.isError ? <ErrorState error={provider.error} onRetry={() => void provider.refetch()} /> : <TableSkeleton rows={8} />}
    </PageLayout>
  )
}
