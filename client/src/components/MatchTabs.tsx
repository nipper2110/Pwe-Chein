import { useTranslation } from 'react-i18next'
import type { MatchTab, MatchTabInfo } from '../utils/matchTabs'

interface Props {
  /** Which tabs the data source can fill. */
  tabs: readonly MatchTabInfo[]
  active: MatchTab
  onChange: (tab: MatchTab) => void
}

export default function MatchTabs({ tabs, active, onChange }: Props) {
  const { t } = useTranslation()
  return (
    <div role="tablist" aria-label={t('match.tablist')} className="flex gap-2">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={`tab-${tab.id}`}
          aria-selected={active === tab.id}
          aria-controls="match-panel"
          onClick={() => onChange(tab.id)}
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
            active === tab.id ? 'bg-pitch text-on-pitch' : 'bg-surface text-slate-300 hover:bg-slate-800'
          }`}
        >
          {t(tab.label)}
        </button>
      ))}
    </div>
  )
}
