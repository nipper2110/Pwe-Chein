import { useTranslation } from 'react-i18next'
import { useProvider } from '../hooks/useProvider'

/** Shows e.g. "Season 2024/25" when the data plan is limited to one season. Nothing for the current season. */
export default function SeasonBadge() {
  const { t } = useTranslation()
  const season = useProvider().data?.season
  if (!season) return null

  return (
    <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-300">
      {t('season.label', { years: `${season}/${String(season + 1).slice(-2)}` })}
    </span>
  )
}
