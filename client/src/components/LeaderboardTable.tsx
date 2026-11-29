import { useTranslation } from 'react-i18next'
import type { LeaderboardRow } from '../api/leaderboard'
import { useFormat } from '../hooks/useFormat'

interface Props {
  rows: LeaderboardRow[]
  /** The visitor's own row when it is below the ones listed. */
  extra?: LeaderboardRow | null
}

export default function LeaderboardTable({ rows, extra }: Props) {
  const { t } = useTranslation()
  const format = useFormat()
  const row = (r: LeaderboardRow) => (
    <tr key={r.rank} className={`border-t border-slate-800 ${r.isMe ? 'bg-pitch/15' : ''}`}>
      <td className="py-2.5 pl-3 font-mono">{r.rank}</td>
      {/* Long nicknames wrap instead of widening the table. */}
      <th scope="row" className="px-2 py-2.5 text-left font-medium [overflow-wrap:anywhere]">
        {r.nickname}
        {r.isMe && <span className="ms-2 rounded bg-pitch px-1.5 py-0.5 text-[10px] font-bold text-on-pitch">{t('leaderboard.you')}</span>}
      </th>
      <td className="px-1 text-center font-mono text-slate-300">{format.number(r.exact)}</td>
      <td className="pr-3 text-right font-mono font-bold">{format.number(r.points)}</td>
    </tr>
  )
  return (
    <div className="overflow-hidden rounded-xl bg-surface">
      <table className="w-full table-fixed text-sm">
        <caption className="sr-only">{t('leaderboard.caption')}</caption>
        <colgroup>
          <col className="w-12" />
          <col />
          <col className="w-16" />
          <col className="w-16" />
        </colgroup>
        <thead className="text-xs text-slate-400">
          <tr>
            <th scope="col" className="py-2 pl-3 text-left">#</th>
            <th scope="col" className="px-2 text-left">{t('leaderboard.player')}</th>
            <th scope="col" className="px-1">{t('leaderboard.exact')}</th>
            <th scope="col" className="pr-3 text-right">{t('leaderboard.points')}</th>
          </tr>
        </thead>
        <tbody>{rows.map(row)}</tbody>
        {extra && (
          <tbody>
            <tr aria-hidden="true">
              <td colSpan={4} className="border-t border-slate-800 text-center text-slate-400">⋯</td>
            </tr>
            {row(extra)}
          </tbody>
        )}
      </table>
    </div>
  )
}
