import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useGoogleLogin } from '../hooks/useAuth'
import { useErrorText } from '../hooks/useErrorText'
import { currentLanguage } from '../i18n'
import { GOOGLE_CLIENT_ID } from '../utils/googleClient'
import GoogleButton from './GoogleButton'

/**
 * "or" + the official Google sign-in button. It draws nothing at all when:
 *  - VITE_GOOGLE_CLIENT_ID is not set (Google sign-in is switched off), or
 *  - Google's script cannot load (offline, or blocked by a privacy extension).
 */
export default function GoogleSignIn({ mode }: { mode: 'signin' | 'signup' }) {
  const { t } = useTranslation()
  const { errorText } = useErrorText()
  const google = useGoogleLogin()
  const [failed, setFailed] = useState(false)

  if (!GOOGLE_CLIENT_ID || failed) return null

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 text-xs text-slate-400">
        <span className="h-px flex-1 bg-slate-800" />
        {t('auth.or')}
        <span className="h-px flex-1 bg-slate-800" />
      </div>
      <GoogleButton
        text={mode === 'signup' ? 'signup_with' : 'signin_with'}
        title={mode === 'signup' ? t('auth.googleSignUp') : t('auth.googleSignIn')}
        onToken={(credential) => google.mutate({ credential, language: currentLanguage() })}
        onUnavailable={() => setFailed(true)}
      />
      {google.isError && (
        <p role="alert" className="text-sm text-amber-500">
          {errorText(google.error)}
        </p>
      )}
      {google.isPending && <p className="text-center text-xs text-slate-400">{t('auth.loggingIn')}</p>}
    </div>
  )
}
