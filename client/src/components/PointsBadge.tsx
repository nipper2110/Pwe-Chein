import { useTranslation } from 'react-i18next'
import type { Prediction } from '../api/predictions'

/** Points for a scored prediction, or why there are none yet. (Red is kept for live matches and goals.) */
export default function PointsBadge({ prediction }: { prediction: Prediction }) {
  const { t } = useTranslation()
  const base = 'inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold'
  if (prediction.status === 'scored') {
    const points = prediction.points ?? 0
    return (
      <span className={`${base} ${points > 0 ? 'bg-pitch text-on-pitch' : 'bg-slate-800 text-slate-300'}`}>
        {t('predictions.points', { count: points })}
      </span>
    )
  }
  if (prediction.status === 'void') return <span className={`${base} border border-slate-700 text-amber-500`}>{t('predictions.notCounted')}</span>
  return <span className={`${base} bg-slate-800 text-slate-300`}>{t('predictions.waiting')}</span>
}
