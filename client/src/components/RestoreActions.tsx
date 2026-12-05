import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDeleteFromRestore, useKeepDeletion, useRestoreAccount } from '../hooks/useAccount'
import { useErrorText } from '../hooks/useErrorText'
import ConfirmCheckbox from './ConfirmCheckbox'

/** The three choices for an account that is waiting to be deleted. */
export default function RestoreActions({ purgeAt }: { purgeAt: string }) {
  const { t } = useTranslation()
  const { errorText } = useErrorText()
  const restore = useRestoreAccount()
  const keep = useKeepDeletion(purgeAt)
  const remove = useDeleteFromRestore()
  const [confirming, setConfirming] = useState(false)
  const [forGood, setForGood] = useState(false)
  const busy = restore.isPending || keep.isPending || remove.isPending
  const error = restore.error ?? keep.error ?? remove.error

  return (
    <div className="space-y-3">
      <button type="button" disabled={busy} onClick={() => restore.mutate()}
        className="w-full rounded-full bg-pitch px-4 py-2 text-sm font-semibold text-on-pitch disabled:opacity-60">
        {t('restore.restore')}
      </button>
      <button type="button" disabled={busy} onClick={() => keep.mutate()}
        className="w-full rounded-full border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-60">
        {t('restore.keep')}
      </button>

      {confirming ? (
        <div className="space-y-3 rounded-lg border border-amber-500 p-3">
          <p className="text-sm text-slate-300">{t('account.delete.permanentHint')}</p>
          <ConfirmCheckbox label={t('account.delete.understandPermanent')} checked={forGood} onChange={setForGood} />
          <button type="button" disabled={!forGood || busy} onClick={() => remove.mutate()}
            className="w-full rounded-full border border-amber-500 px-4 py-2 text-sm font-semibold text-amber-500 hover:bg-slate-800 disabled:opacity-50">
            {t('account.delete.confirmPermanent')}
          </button>
          <button type="button" onClick={() => { setConfirming(false); setForGood(false) }}
            className="w-full rounded-full px-4 py-1.5 text-sm text-slate-300 hover:bg-slate-800">
            {t('account.delete.cancel')}
          </button>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => setConfirming(true)}
          className="w-full rounded-full px-4 py-2 text-sm text-amber-500 underline underline-offset-2 hover:no-underline">
          {t('account.delete.permanent')}
        </button>
      )}

      {error && <p role="alert" className="text-sm text-amber-500">{errorText(error)}</p>}
    </div>
  )
}
