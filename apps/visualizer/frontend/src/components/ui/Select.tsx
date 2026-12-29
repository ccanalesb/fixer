import { forwardRef, type SelectHTMLAttributes } from 'react'

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  /** Classes for the wrapper that carries the chevron (e.g. `w-full`, `min-w-[8rem]`). */
  wrapperClassName?: string
}

/**
 * A styled native `<select>`: the menu stays the platform's own (so touch devices open their native
 * picker), while the field keeps the design system's border, focus ring and a chevron drawn inside the
 * box — never clipped or pushed out by the browser's default arrow. The chevron ignores pointer
 * events and the select keeps right padding for it, so the chosen label never runs under it.
 *
 * Sizing comes from `className`; the 16px mobile text keeps iOS from zooming the page on focus.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ wrapperClassName = '', className = '', children, ...props }, ref) => (
    <span className={`relative block min-w-0 ${wrapperClassName}`.trim()}>
      <select
        ref={ref}
        className={`w-full min-w-0 cursor-pointer touch-manipulation appearance-none rounded-base border border-border bg-bg pl-3 pr-9 text-base text-text transition-all hover:border-border-strong focus:border-transparent focus:outline-none focus:ring-2 focus:ring-accent disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm ${className}`.trim()}
        {...props}
      >
        {children}
      </select>
      <svg
        aria-hidden="true"
        data-testid="select-chevron"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary"
      >
        <path d="M5 7.5 10 12.5 15 7.5" />
      </svg>
    </span>
  ),
)

Select.displayName = 'Select'
