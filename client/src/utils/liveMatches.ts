import type { Fixture } from '../types/fixture'
import { isLive } from './fixtureStatus'

const byKickoff = (a: Fixture, b: Fixture): number => a.fixture.date.localeCompare(b.fixture.date)

/**
 * Splits a page's matches into "Live now" and the rest.
 *
 * The page has two answers that were fetched at different moments: the day list and the live list. If each section
 * used only its own answer, a match could show a LIVE or HT badge in a league list and be missing from "Live now".
 * So the rule is: a match is live if the live list has it (that copy wins, it is refreshed most often) OR the day
 * list says it is live (including half-time). A live match then never appears in the other lists.
 */
export function splitLive(day: Fixture[], live: Fixture[]): { live: Fixture[]; rest: Fixture[] } {
  const listed = new Set(live.map((f) => f.fixture.id))
  const merged = [...live, ...day.filter((f) => isLive(f) && !listed.has(f.fixture.id))].sort(byKickoff)
  const liveIds = new Set(merged.map((f) => f.fixture.id))
  return { live: merged, rest: day.filter((f) => !liveIds.has(f.fixture.id)) }
}
