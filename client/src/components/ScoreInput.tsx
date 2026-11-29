interface Props {
  label: string
  value: string
  onChange: (value: string) => void
  autoFocus?: boolean
}

/** One small number box. A text input with a numeric keypad: no spinner arrows, no accidental scroll changes. */
export default function ScoreInput({ label, value, onChange, autoFocus }: Props) {
  return (
    <input type="text" inputMode="numeric" autoComplete="off" aria-label={label} value={value} autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.target.select()}
      className="h-10 w-12 rounded-lg border border-slate-700 bg-base text-center font-mono text-lg text-white" />
  )
}
