interface Props {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export default function ConfirmCheckbox({ label, checked, onChange }: Props) {
  return (
    <label className="flex items-start gap-3 text-sm text-slate-300">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-pitch" />
      <span>{label}</span>
    </label>
  )
}
