import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useProvider } from '../hooks/useProvider'

/** Small footer shown on every page: legal links, the copyright line and the data credit. */
export default function SiteFooter() {
  const { t } = useTranslation()
  const provider = useProvider().data?.provider
  const link = 'inline-block py-1 underline-offset-2 hover:text-slate-200 hover:underline' // at least 24px tall to tap
  return (
    <footer className="mt-8 border-t border-slate-800 pt-4 text-xs text-slate-400">
      <nav aria-label={t('footer.nav')} className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link to="/privacy" className={link}>{t('footer.privacy')}</Link>
        <span aria-hidden="true">·</span>
        <Link to="/terms" className={link}>{t('footer.terms')}</Link>
        <span className="ms-auto">{t('footer.copyright')}</span>
      </nav>
      {/* Shown once the server has told us which data source is active, so we never credit the wrong one. */}
      {provider?.url && (
        <p className="mt-1">
          {t('footer.data')}{' '}
          <a href={provider.url} className={`underline ${link}`}>{provider.name}</a>
        </p>
      )}
    </footer>
  )
}
