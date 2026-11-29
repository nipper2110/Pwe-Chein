import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'
import { useUser } from '../hooks/useAuth'
import { useNow } from '../hooks/useNow'
import { useMatchPredictions } from '../hooks/usePredictions'
import type { Fixture } from '../types/fixture'
import { predictionWindow } from '../utils/predictions'
import PredictionView from './PredictionView'

/** The prediction box on the match page. Logged-out visitors are invited to log in while the match is upcoming. */
export default function PagePrediction({ match }: { match: Fixture }) {
  const { t } = useTranslation()
  const user = useUser()
  const now = useNow(30_000)
  const predictions = useMatchPredictions(match.fixture.id)
  const { pathname } = useLocation()

  if (user.data) {
    return predictions.data ? <PredictionView match={match} prediction={predictions.data.get(match.fixture.id)} page /> : null
  }
  if (!user.isSuccess || predictionWindow(match, now) !== 'open') return null
  return (
    <p className="rounded-xl bg-surface p-4 text-center text-sm">
      <Link to="/login" state={{ from: pathname }} className="font-medium text-pitch underline underline-offset-2 hover:no-underline">
        {t('predictions.loginToPredict')}
      </Link>
    </p>
  )
}
