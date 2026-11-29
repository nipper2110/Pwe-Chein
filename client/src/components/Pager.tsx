import { useTranslation } from 'react-i18next'

interface Props {
  page: number
  pages: number
  onChange: (page: number) => void
}

export default function Pager({ page, pages, onChange }: Props) {
  const { t } = useTranslation()
  if (pages <= 1) return null
  const button = 'rounded-full bg-surface px-4 py-1.5 text-sm font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50'
  return (
    <nav aria-label={t('predictions.pages')} className="flex items-center justify-center gap-3">
      <button type="button" className={button} disabled={page <= 1} onClick={() => onChange(page - 1)}>{t('predictions.previous')}</button>
      <span className="text-sm text-slate-400">{t('predictions.pageOf', { page, pages })}</span>
      <button type="button" className={button} disabled={page >= pages} onClick={() => onChange(page + 1)}>{t('predictions.next')}</button>
    </nav>
  )
}
