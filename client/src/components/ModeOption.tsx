interface Props {
  title: string
  description: string
  checked: boolean
  onSelect: () => void
}

/** One of the two ways to delete an account, as a large radio button. */
export default function ModeOption({ title, description, checked, onSelect }: Props) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${checked ? 'border-pitch' : 'border-slate-700'}`}>
      <input type="radio" name="deletion-mode" checked={checked} onChange={onSelect} className="mt-0.5 size-5 shrink-0 accent-pitch" />
      <span className="space-y-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-slate-400">{description}</span>
      </span>
    </label>
  )
}
