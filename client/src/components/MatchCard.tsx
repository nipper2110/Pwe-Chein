import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useFormat } from '../hooks/useFormat'
import { useLabels } from '../hooks/useLabels'
import type { Fixture, Team } from '../types/fixture'
import { isFinished, isLive, isNotStarted } from '../utils/fixtureStatus'
import { resultFor } from '../utils/results'
import CardPrediction from './CardPrediction'
import LeagueLogo from './LeagueLogo'
import LiveBadge from './LiveBadge'

interface TeamNameProps {
  team: Team
  align: 'left' | 'right'
  /** On a team's page: the page's own team is muted and the opponent is bold, so rows scan faster. */
  role?: 'own' | 'opponent'
}

function TeamName({ team, align, role }: TeamNameProps) {
  const nameClass = role === 'own' ? 'text-slate-400' : role === 'opponent' ? 'font-bold text-white' : ''
  return (
    // min-w-0 lets a long name shrink and wrap (up to two lines) instead of pushing the row past the card.
    <div className={`flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2 ${align === 'right' ? 'flex-row-reverse text-right' : ''}`}>
      <img src={team.logo} alt="" loading="lazy" className="h-6 w-6 shrink-0 object-contain" />
      <span className={`line-clamp-2 min-w-0 text-sm leading-snug [overflow-wrap:anywhere] ${nameClass}`}>{team.name}</span>
    </div>
  )
}

// Left edge colour on a team's page. Amber for losses, because red is only for live/goals.
const RESULT_STYLE = {
  W: { border: 'border-l-pitch', label: 'results.win' },
  D: { border: 'border-l-slate-500', label: 'results.draw' },
  L: { border: 'border-l-amber-500', label: 'results.loss' },
} as const

const roleOf = (teamId: number, ownId: number | undefined): TeamNameProps['role'] =>
  ownId === undefined ? undefined : teamId === ownId ? 'own' : 'opponent'

interface Props {
  match: Fixture
  /** Show the match date (for lists that span many days, like a team's results). */
  showDate?: boolean
  /** Colour the card by this team's result (win/draw/loss). */
  resultForTeamId?: number
  /** Show the competition name and logo (for lists that mix competitions). */
  showCompetition?: boolean
}

export default function MatchCard({ match, showDate = false, resultForTeamId, showCompetition = false }: Props) {
  const { t } = useTranslation()
  const format = useFormat()
  const labels = useLabels()
  const { status } = match.fixture
  const live = isLive(match)
  const result = resultForTeamId ? resultFor(resultForTeamId, match) : null
  const style = result ? RESULT_STYLE[result] : null

  return (
    // The prediction row sits NEXT TO the link, not inside it: inputs and buttons are not allowed inside a link.
    <div className={`border-t border-slate-800 first:border-t-0 ${style ? `border-l-4 ${style.border}` : ''}`}>
      <Link to={`/match/${match.fixture.id}`} className="block px-3 py-3 transition hover:bg-slate-800/60 sm:px-4">
        {showCompetition && (
          <p className="mb-2 flex items-center gap-1.5 text-[11px] text-slate-400">
            <LeagueLogo src={match.league.logo} size="sm" />
            {match.league.name}
          </p>
        )}
        <div className="flex items-center gap-2 sm:gap-3">
          <TeamName team={match.teams.home} align="left" role={roleOf(match.teams.home.id, resultForTeamId)} />

          <div className={`flex shrink-0 flex-col items-center gap-1 ${showDate ? 'w-20 sm:w-24' : 'w-16 sm:w-20'}`}>
            {showDate && (
              <span className="whitespace-nowrap text-[10px] text-slate-400">
                {format.date(match.fixture.date, { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
            )}
            {isNotStarted(match) ? (
              <span className="font-mono text-sm text-slate-300">{format.time(match.fixture.date)}</span>
            ) : (
              <span className={`font-mono text-lg font-bold ${live ? 'text-live-text' : ''}`}>
                {match.goals.home ?? 0} - {match.goals.away ?? 0}
              </span>
            )}
            {live && <LiveBadge status={status.short} minute={status.elapsed} />}
            {!live && !isNotStarted(match) && (
              <span className="text-[10px] uppercase text-slate-400">
                {isFinished(match) ? t('timeline.FT') : labels.status(status)}
              </span>
            )}
            {style && <span className="sr-only">{t(style.label)}</span>}
          </div>

          <TeamName team={match.teams.away} align="right" role={roleOf(match.teams.away.id, resultForTeamId)} />
        </div>
      </Link>
      <CardPrediction match={match} />
    </div>
  )
}
