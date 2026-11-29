import { useTranslation } from 'react-i18next'

/** How points work, in a few lines. */
export default function PointsRules() {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="rules-title" className="space-y-2 rounded-xl bg-surface p-4 text-sm text-slate-300">
      <h2 id="rules-title" className="font-semibold">{t('leaderboard.rules.title')}</h2>
      <ul className="list-disc space-y-1 ps-5 marker:text-slate-500">
        <li>{t('leaderboard.rules.exact')}</li>
        <li>{t('leaderboard.rules.difference')}</li>
        <li>{t('leaderboard.rules.result')}</li>
        <li>{t('leaderboard.rules.wrong')}</li>
      </ul>
      <p className="text-xs text-slate-400">{t('leaderboard.rules.score')}</p>
      <p className="text-xs text-slate-400">{t('leaderboard.rules.ties')}</p>
    </section>
  )
}
