import type { Fixture } from '../types/fixture'
import { isNotStarted } from './fixtureStatus'

export const MAX_GOALS = 20
const HORIZON_MS = 7 * 24 * 60 * 60 * 1000

/** Only decides what to SHOW. The server checks kick-off again with its own clock and data. */
export function predictionWindow(match: Fixture, now: number): 'open' | 'too_early' | 'closed' {
  const untilKickoff = new Date(match.fixture.date).getTime() - now
  if (!isNotStarted(match) || untilKickoff <= 0) return 'closed'
  return untilKickoff > HORIZON_MS ? 'too_early' : 'open'
}

/** Keeps only digits, also accepting Burmese (၀-၉) and Thai (๐-๙) ones from those keyboards. */
export function toGoalDigits(input: string): string {
  return input
    .replace(/[၀-၉]/g, (d) => String(d.charCodeAt(0) - 0x1040))
    .replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50))
    .replace(/\D/g, '')
    .slice(0, 2)
}

export const isGoals = (text: string): boolean => text !== '' && Number(text) <= MAX_GOALS
