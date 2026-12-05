import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTheme } from '../hooks/useTheme'
import { GOOGLE_CLIENT_ID } from '../utils/googleClient'
import { loadGoogleScript } from '../utils/googleScript'

// Google wants initialize() called once. Its callback goes to whichever button is on screen right now.
let initialized = false
let onCredential: (credential: string) => void = () => {}

interface Props {
  text: 'signin_with' | 'signup_with' | 'continue_with'
  /** The accessible name of Google's button, in the site's language. */
  title: string
  /** Receives the Google ID token after the person signs in. */
  onToken: (credential: string) => void
  /** Called if Google's script cannot load (offline, or blocked by a privacy extension). */
  onUnavailable?: () => void
}

/** The official Google button. It follows the site's language, light/dark theme and the width around it. */
export default function GoogleButton({ text, title, onToken, onUnavailable }: Props) {
  const { i18n } = useTranslation()
  const { theme } = useTheme()
  const wrapper = useRef<HTMLDivElement>(null) // full width of the form: we measure this one
  const holder = useRef<HTMLDivElement>(null) // Google draws the button in here
  const [width, setWidth] = useState(0) // measured width in whole pixels (0 = not measured yet)
  const unavailable = useRef(onUnavailable)

  // Keep `width` equal to the form's width. Google's iframe sits inside `wrapper` and is never wider than 400px,
  // so it cannot change the wrapper's width: no feedback loop. setWidth with the same number does nothing.
  useEffect(() => {
    const el = wrapper.current
    if (!el) return
    const measure = () => setWidth(Math.floor(el.getBoundingClientRect().width))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Point Google's callback at the current handler (done in an effect, not during rendering).
  useEffect(() => {
    onCredential = onToken
    unavailable.current = onUnavailable
  })

  // (Re)draw the button whenever the language, theme or width changes: Google draws it inside its own iframe.
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || width === 0) return
    let cancelled = false
    let stopWatching = () => {}
    loadGoogleScript()
      .then(() => {
        const el = holder.current
        if (cancelled || !el || !window.google) return
        if (!initialized) {
          window.google.accounts.id.initialize({
            client_id: GOOGLE_CLIENT_ID,
            callback: (response) => onCredential(response.credential),
            ux_mode: 'popup',
          })
          initialized = true
        }
        el.replaceChildren()
        // Google writes the iframe's accessible title itself (in whatever language it picks), so we set it ourselves
        // to match the site's language. The iframe appears a moment after renderButton() returns.
        const observer = new MutationObserver(() => {
          const frame = el.querySelector('iframe')
          if (frame && frame.title !== title) frame.title = title
        })
        observer.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['title'] })
        stopWatching = () => observer.disconnect()
        window.google.accounts.id.renderButton(el, {
          type: 'standard',
          theme: theme === 'dark' ? 'filled_black' : 'outline',
          size: 'large',
          text,
          shape: 'pill',
          logo_alignment: 'left',
          width: Math.min(400, Math.max(200, width)), // Google needs a pixel width between 200 and 400
          locale: i18n.language, // "en", "my" or "th": the button's own text is written by Google in this language
        })
      })
      .catch(() => {
        if (!cancelled) unavailable.current?.()
      })
    return () => {
      cancelled = true
      stopWatching()
    }
  }, [theme, i18n.language, text, title, width])

  return (
    // min-h keeps the page from jumping when Google's button appears.
    // color-scheme: light stops the iframe from getting an opaque white box in dark mode (only this wrapper).
    <div ref={wrapper} className="w-full" style={{ colorScheme: 'light' }}>
      <div ref={holder} className="flex min-h-11 justify-center" />
    </div>
  )
}
