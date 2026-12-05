import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { DeletionMode } from '../api/account'
import type { User } from '../api/auth'
import { useDeleteAccount } from '../hooks/useAccount'
import { useErrorText } from '../hooks/useErrorText'
import { GOOGLE_CLIENT_ID } from '../utils/googleClient'
import { CONTACT_EMAIL } from '../utils/legal'
import ConfirmCheckbox from './ConfirmCheckbox'
import DeletionSummary from './DeletionSummary'
import FormField from './FormField'
import GoogleButton from './GoogleButton'
import ModeOption from './ModeOption'

export default function DeleteAccountForm({ user, onCancel }: { user: User; onCancel: () => void }) {
  const { t } = useTranslation()
  const { errorText } = useErrorText()
  const remove = useDeleteAccount()
  const [mode, setMode] = useState<DeletionMode>('recoverable')
  const [understood, setUnderstood] = useState(false)
  const [forGood, setForGood] = useState(false) // the extra confirmation for permanent deletion
  const [password, setPassword] = useState('')
  const [googleFailed, setGoogleFailed] = useState(false)

  const ready = understood && (mode === 'recoverable' || forGood) && !remove.isPending
  const google = user.signIn.google && Boolean(GOOGLE_CLIENT_ID) && !googleFailed
  const action = mode === 'permanent' ? t('account.delete.confirmPermanent') : t('account.delete.confirm')

  const choose = (next: DeletionMode) => {
    setMode(next)
    setForGood(false)
    remove.reset()
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (ready && password) remove.mutate({ mode, proof: { password } })
  }

  return (
    <div className="space-y-4">
      <DeletionSummary />

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">{t('account.delete.how')}</legend>
        <ModeOption title={t('account.delete.recoverable')} description={t('account.delete.recoverableHint')}
          checked={mode === 'recoverable'} onSelect={() => choose('recoverable')} />
        <ModeOption title={t('account.delete.permanent')} description={t('account.delete.permanentHint')}
          checked={mode === 'permanent'} onSelect={() => choose('permanent')} />
      </fieldset>

      <ConfirmCheckbox label={t('account.delete.understand')} checked={understood} onChange={setUnderstood} />
      {mode === 'permanent' && (
        <div className="rounded-lg border border-amber-500 p-3">
          <ConfirmCheckbox label={t('account.delete.understandPermanent')} checked={forGood} onChange={setForGood} />
        </div>
      )}

      {user.signIn.password && (
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          <FormField label={t('account.delete.password')} name="password" type="password" autoComplete="current-password"
            value={password} onChange={(e) => { setPassword(e.target.value); remove.reset() }} />
          <button type="submit" disabled={!ready || !password}
            className="w-full rounded-full border border-amber-500 px-4 py-2 text-sm font-semibold text-amber-500 hover:bg-slate-800 disabled:opacity-50">
            {remove.isPending ? t('account.delete.deleting') : action}
          </button>
        </form>
      )}

      {google && (
        <div className="space-y-2">
          <p className="text-sm text-slate-300">{user.signIn.password ? t('account.delete.orGoogle') : t('account.delete.google')}</p>
          {/* Google's button cannot be disabled, so it only appears once the boxes above are ticked. */}
          {ready ? (
            <GoogleButton text="continue_with" title={action} onUnavailable={() => setGoogleFailed(true)}
              onToken={(credential) => remove.mutate({ mode, proof: { googleCredential: credential } })} />
          ) : (
            <p className="text-xs text-slate-400">{t('account.delete.tickFirst')}</p>
          )}
        </div>
      )}

      {!user.signIn.password && !google && (
        <p className="text-sm text-amber-500">{t('account.delete.googleUnavailable', { email: CONTACT_EMAIL })}</p>
      )}

      {remove.isError && <p role="alert" className="text-sm text-amber-500">{errorText(remove.error)}</p>}

      <button type="button" onClick={onCancel} className="w-full rounded-full px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">
        {t('account.delete.cancel')}
      </button>
    </div>
  )
}
