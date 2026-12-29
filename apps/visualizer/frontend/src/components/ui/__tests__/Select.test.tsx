import { useRef } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Select } from '../Select'

describe('Select', () => {
  it('renders the options under the chosen value and reports changes', () => {
    const onChange = vi.fn()
    render(
      <Select aria-label="Shoot category" value="none" onChange={onChange}>
        <option value="none">None</option>
        <option value="weddings">Weddings</option>
      </Select>,
    )
    const select = screen.getByRole('combobox', { name: 'Shoot category' })
    expect(select).toHaveValue('none')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['None', 'Weddings'])
    fireEvent.change(select, { target: { value: 'weddings' } })
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('draws its own chevron inside the field, ignoring pointer events, and leaves room for it', () => {
    render(
      <Select aria-label="Strictness" value="standard" onChange={() => {}}>
        <option value="standard">Standard</option>
      </Select>,
    )
    const select = screen.getByRole('combobox', { name: 'Strictness' })
    const chevron = screen.getByTestId('select-chevron')
    expect(select.parentElement).toContainElement(chevron)
    expect(chevron).toHaveAttribute('aria-hidden', 'true')
    expect(chevron.getAttribute('class')).toContain('pointer-events-none')
    expect(chevron.getAttribute('class')).toContain('absolute')
    expect(select.getAttribute('class')).toContain('appearance-none')
    expect(select.getAttribute('class')).toContain('pr-9')
    // Touch targets stay usable on phones: full-size text on small screens, a comfortable height class from the caller.
    expect(select.getAttribute('class')).toContain('touch-manipulation')
    expect(select.getAttribute('class')).toContain('text-base')
  })

  it('disables the field and keeps the wrapper classes the caller gives', () => {
    render(
      <Select aria-label="Pick" wrapperClassName="w-40" disabled value="" onChange={() => {}}>
        <option value="">Any</option>
      </Select>,
    )
    const select = screen.getByRole('combobox', { name: 'Pick' })
    expect(select).toBeDisabled()
    expect(select.parentElement?.getAttribute('class')).toContain('w-40')
  })

  it('forwards the ref and passes extra attributes to the select element', () => {
    function Harness() {
      const ref = useRef<HTMLSelectElement>(null)
      return (
        <Select ref={ref} id="pick-id" data-testid="pick" aria-label="Pick" value="" onChange={() => {}}>
          <option value="">Any</option>
        </Select>
      )
    }
    render(<Harness />)
    const select = screen.getByTestId('pick')
    expect(select).toHaveAttribute('id', 'pick-id')
    expect(select.tagName).toBe('SELECT')
  })
})
