import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Prediction } from '../api/predictions'
import { useNow } from '../hooks/useNow'
import type { Fixture } from '../types/fixture'
import { predictionWindow } from '../utils/predictions'
import PredictionForm from './PredictionForm'
import SavedPrediction from './SavedPrediction'

interface ViewProps {
  match: Fixture
  prediction: Prediction | undefined
  /** On the match page the form starts open; on a card it sits behind a "Predict" button. */
  page?: boolean
}

/** One match's prediction: the "Predict" button, the form, or what was saved. Used on cards and the match page. */
export default function PredictionView({ match, prediction, page = false }: ViewProps) {
  const { t } = useTranslation()
  const now = useNow(30_000) // so the button disappears at kick-off without a reload
  const [editing, setEditing] = useState(false)
  const state = predictionWindow(match, now)
  // A prediction that already got a result (or was cancelled) can never change.
  const open = state === 'open' && (!prediction || prediction.status === 'pending')

  let content = null
  if (open && (editing || (page && !prediction))) {
    content = (
      <PredictionForm match={match} initial={prediction} onSaved={() => setEditing(false)}
        onCancel={editing ? () => setEditing(false) : undefined} />
    )
  } else if (prediction) {
    content = <SavedPrediction prediction={prediction} locked={state === 'closed'} onChange={open ? () => setEditing(true) : undefined} />
  } else if (open) {
    content = (
      <div className="text-center">
        <button type="button" onClick={() => setEditing(true)}
          className="rounded-full border border-slate-700 px-4 py-1 text-xs font-semibold text-pitch hover:bg-slate-800">
          {t('predictions.predict')}
          <span className="sr-only"> {t('match.versus', { home: match.teams.home.name, away: match.teams.away.name })}</span>
        </button>
      </div>
    )
  } else if (page && state === 'too_early') {
    content = <p className="text-center text-xs text-slate-400">{t('predictions.tooEarly')}</p>
  }

  if (!content) return null
  if (!page) return <div className="px-4 pb-3">{content}</div>
  return (
    <section aria-labelledby="prediction-title" className="space-y-2 rounded-xl bg-surface p-4">
      <h2 id="prediction-title" className="text-center text-sm font-semibold">{t('predictions.title')}</h2>
      {content}
      {open && <p className="text-center text-xs text-slate-400">{t('predictions.lockHint')}</p>}
    </section>
  )
}
