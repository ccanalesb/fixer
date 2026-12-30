/** A small on/off toggle switch, shared by the module control panels. */
export function RowSwitch({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: (v: boolean) => void }) {
  return (
    <label className="relative inline-flex h-[19px] w-[34px] flex-none cursor-pointer">
      <input
        type="checkbox"
        className="peer sr-only"
        aria-label={label}
        checked={checked}
        onChange={(e) => onToggle(e.target.checked)}
      />
      <span className="absolute inset-0 rounded-full bg-border-strong transition peer-checked:bg-accent" />
      <span className="absolute left-0.5 top-0.5 h-[15px] w-[15px] rounded-full bg-white transition peer-checked:translate-x-[15px]" />
    </label>
  )
}
