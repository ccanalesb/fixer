import type { SelectFilterDescriptor } from '../types'
import { Select } from '../../ui/Select'

export type SelectFilterProps = {
  descriptor: SelectFilterDescriptor
  value: unknown
  onChange: (value: unknown) => void
  disabled?: boolean
}

function displayValue(value: unknown): string {
  if (value === '' || value === undefined || value === null) return ''
  return String(value)
}

export function SelectFilter({ descriptor, value, onChange, disabled }: SelectFilterProps) {
  return (
    <Select
      wrapperClassName={descriptor.className}
      className="h-11 sm:h-9"
      value={displayValue(value)}
      onChange={(e) => {
        const raw = e.target.value
        if (descriptor.numberValue) {
          onChange(raw === '' ? '' : Number(raw))
        } else {
          onChange(raw)
        }
      }}
      disabled={disabled}
      aria-label={descriptor.label}
    >
      {descriptor.options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </Select>
  )
}
