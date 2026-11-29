import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Score } from '../api/predictions'
import { useErrorText } from '../hooks/useErrorText'
import { useSavePrediction } from '../hooks/usePredictions'
import type { Fixture } from '../types/fixture'
import { isGoals, toGoalDigits } from '../utils/predictions'
import ScoreInput from './ScoreInput'

interface Props {
  match: Fixture
  initial?: Score
  /** Called after a successful save. */
  onSaved: () => void
  onCancel?: () => void
}

export default function PredictionForm({ match, initial, onSaved, onCancel }: Props) {
  const { t } = useTranslation()
  const { errorText } = useErrorText()
  const save = useSavePrediction()
  const [home, setHome] = useState(initial ? String(initial.home) : '')
  const [away, setAway] = useState(initial ? String(initial.away) : '')
  const valid = isGoals(home) && isGoals(away)

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    save.mutate({ matchId: match.fixture.id, home: Number(home), away: Number(away) }, { onSuccess: onSaved })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-2" noValidate>
      <div className="flex items-center justify-center gap-2">
        <ScoreInput label={t('predictions.goalsFor', { team: match.teams.home.name })} value={home}
          onChange={(v) => setHome(toGoalDigits(v))} autoFocus={Boolean(onCancel)} />
        <span aria-hidden="true" className="text-slate-400">–</span>
        <ScoreInput label={t('predictions.goalsFor', { team: match.teams.away.name })} value={away}
          onChange={(v) => setAway(toGoalDigits(v))} />
      </div>
      <div className="flex items-center justify-center gap-2">
        <button type="submit" disabled={!valid || save.isPending}
          className="rounded-full bg-pitch px-4 py-1.5 text-sm font-semibold text-on-pitch disabled:opacity-60">
          {save.isPending ? t('predictions.saving') : t('predictions.save')}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-full px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800">
            {t('predictions.cancel')}
          </button>
        )}
      </div>
      {save.isError && <p role="alert" className="text-center text-xs text-amber-500">{errorText(save.error)}</p>}
    </form>
  )
}
