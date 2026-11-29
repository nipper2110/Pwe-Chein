import { useTranslation } from 'react-i18next'
import { useNickname } from '../hooks/useNickname'
import ErrorState from './ErrorState'
import NicknameFields from './NicknameFields'
import TableSkeleton from './TableSkeleton'

/** The public name shown on the leaderboard, changeable on the Account page. */
export default function NicknameForm() {
  const { t } = useTranslation()
  const nickname = useNickname()
  return (
    <section aria-labelledby="nickname-title" className="space-y-3 rounded-xl bg-surface p-4">
      <h2 id="nickname-title" className="font-semibold">{t('nickname.title')}</h2>
      {nickname.isPending && <TableSkeleton rows={2} />}
      {nickname.isError && <ErrorState error={nickname.error} onRetry={() => void nickname.refetch()} />}
      {nickname.data && <NicknameFields state={nickname.data} />}
    </section>
  )
}
