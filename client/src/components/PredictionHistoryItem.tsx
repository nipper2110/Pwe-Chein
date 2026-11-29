import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { Prediction } from '../api/predictions'
import { useFormat } from '../hooks/useFormat'
import LeagueLogo from './LeagueLogo'
import PointsBadge from './PointsBadge'

interface Props {
  prediction: Prediction
  /** false for predictions made with another data provider: their match id would open the wrong match. */
  linkable: boolean
}

export default function PredictionHistoryItem({ prediction: p, linkable }: Props) {
  const { t } = useTranslation()
  const format = useFormat()
  const teams = t('match.versus', { home: p.match.home.name, away: p.match.away.name })
  return (
    <li className="space-y-2 rounded-xl bg-surface p-4">
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
        <LeagueLogo src={p.match.competition.logo} size="sm" />
        {p.match.competition.name}
        <span aria-hidden="true">·</span>
        {format.date(p.kickoff, { day: 'numeric', month: 'short', year: 'numeric' })} {format.time(p.kickoff)}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 break-words text-sm font-semibold">
          {linkable ? <Link to={`/match/${p.matchId}`} className="hover:text-pitch">{teams}</Link> : teams}
        </h2>
        <PointsBadge prediction={p} />
      </div>
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div className="flex gap-2">
          <dt className="text-slate-400">{t('predictions.yours')}</dt>
          <dd className="whitespace-nowrap font-mono font-bold">{p.home} – {p.away}</dd>
        </div>
        {p.result && (
          <div className="flex gap-2">
            <dt className="text-slate-400">{t('predictions.result')}</dt>
            <dd className="whitespace-nowrap font-mono font-bold">{p.result.home} – {p.result.away}</dd>
          </div>
        )}
      </dl>
      {p.status === 'scored' && p.includesExtraTime && <p className="text-xs text-amber-500">{t('predictions.extraTimeNote')}</p>}
      {p.status === 'void' && p.voidReason && <p className="text-xs text-slate-400">{t(`predictions.void.${p.voidReason}`)}</p>}
    </li>
  )
}
