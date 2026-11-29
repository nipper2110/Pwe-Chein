import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/http'
import type { NicknameState } from '../api/nickname'
import { useErrorText } from '../hooks/useErrorText'
import { useFormat } from '../hooks/useFormat'
import { useSaveNickname } from '../hooks/useNickname'
import FormField from './FormField'

export default function Fields({ state }: { state: NicknameState }) {
  const { t } = useTranslation()
  const format = useFormat()
  const { errorText, fieldText } = useErrorText()
  const save = useSaveNickname()
  const [value, setValue] = useState(state.nickname)
  const waiting = state.canChangeAt !== null
  const fieldError = save.error instanceof ApiError ? fieldText(save.error.fields.nickname) : undefined

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    // The server cleans the name (invisible characters, outer spaces); show what was really saved.
    save.mutate(value, { onSuccess: (saved) => setValue(saved.nickname) })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-2" noValidate>
      {/* No maxLength: the browser would count differently from our server (which counts code points). */}
      <FormField label={t('nickname.label')} name="nickname" autoComplete="off" value={value} disabled={waiting}
        onChange={(e) => { setValue(e.target.value); save.reset() }} error={fieldError} />
      <p className="text-xs text-slate-400">{t('nickname.hint')}</p>
      {state.canChangeAt && (
        <p className="text-xs text-slate-400">
          {t('nickname.waitUntil', { date: `${format.date(state.canChangeAt, { day: 'numeric', month: 'short', year: 'numeric' })} ${format.time(state.canChangeAt)}` })}
        </p>
      )}
      {save.isError && !fieldError && <p role="alert" className="text-sm text-amber-500">{errorText(save.error)}</p>}
      {save.isSuccess && <p role="status" className="text-sm text-pitch">{t('nickname.saved')}</p>}
      {!waiting && (
        <button type="submit" disabled={save.isPending || value === state.nickname}
          className="rounded-full bg-pitch px-4 py-2 text-sm font-semibold text-on-pitch disabled:opacity-60">
          {save.isPending ? t('predictions.saving') : t('nickname.save')}
        </button>
      )}
    </form>
  )
}
