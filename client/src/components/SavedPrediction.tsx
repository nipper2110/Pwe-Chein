import { useTranslation } from 'react-i18next'
import type { Prediction } from '../api/predictions'
import PointsBadge from './PointsBadge'

interface Props {
  prediction: Prediction
  /** Given while it can still be changed. */
  onChange?: () => void
  /** The match has started or finished. */
  locked: boolean
}

/** "Your prediction: 2–1", with either a Change button or the points / state. */
export default function SavedPrediction({ prediction, onChange, locked }: Props) {
  const { t } = useTranslation()
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-slate-300">
      <span>
        {t('predictions.yours')} <span className="whitespace-nowrap font-mono font-bold">{prediction.home} – {prediction.away}</span>
      </span>
      {onChange ? (
        <button type="button" onClick={onChange} className="rounded-full px-2 py-1 font-medium text-pitch underline underline-offset-2 hover:no-underline">
          {t('predictions.change')}
        </button>
      ) : (
        locked && <PointsBadge prediction={prediction} />
      )}
    </p>
  )
}
