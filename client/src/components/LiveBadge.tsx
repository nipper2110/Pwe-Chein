import { useTranslation } from 'react-i18next'

interface Props {
  /** The match status code; "HT" (half-time) gets its own label. */
  status: string
  minute?: number | null
}

export default function LiveBadge({ status, minute }: Props) {
  const { t } = useTranslation()
  const halfTime = status === 'HT'
  return (
    <span className="inline-flex animate-pulse items-center gap-1 rounded bg-live px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#ffffff]">
      {t(halfTime ? 'live.halfTime' : 'live.badge')}
      {/* No minute at half-time. The minute is always written with Western digits. */}
      {!halfTime && minute ? ` ${minute}'` : ''}
    </span>
  )
}
