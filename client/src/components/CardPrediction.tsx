import { useUser } from '../hooks/useAuth'
import { useCardPredictions } from '../hooks/usePredictions'
import type { Fixture } from '../types/fixture'
import PredictionView from './PredictionView'

/** The prediction row under a match card. Draws nothing for logged-out visitors. */
export default function CardPrediction({ match }: { match: Fixture }) {
  const user = useUser()
  const predictions = useCardPredictions()
  if (!user.data || !predictions.data) return null
  return <PredictionView match={match} prediction={predictions.data.get(match.fixture.id)} />
}
