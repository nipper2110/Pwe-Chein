import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { User } from '../api/auth'
import DeleteAccountForm from './DeleteAccountForm'

/** "Delete account" on the Account page. Closed at first, so nobody starts it by accident. */
export default function DeleteAccountSection({ user }: { user: User }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <section aria-labelledby="delete-title" className="space-y-3 rounded-xl border border-slate-800 bg-surface p-4">
      <h2 id="delete-title" className="font-semibold">{t('account.delete.title')}</h2>
      {open ? (
        <DeleteAccountForm user={user} onCancel={() => setOpen(false)} />
      ) : (
        <>
          <p className="text-sm text-slate-400">{t('account.delete.intro')}</p>
          <button type="button" onClick={() => setOpen(true)}
            className="rounded-full border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800">
            {t('account.delete.start')}
          </button>
        </>
      )}
    </section>
  )
}
