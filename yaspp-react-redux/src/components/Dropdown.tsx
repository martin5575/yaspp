import { createContext, useContext, useEffect, useRef, type ReactNode, type MouseEvent as ReactMouseEvent } from 'react'

type Toggle = (e?: Event | ReactMouseEvent) => void

// Small replacement for reactstrap's Dropdown (same props as used here, same
// Bootstrap classes). The menu opens below the toggle via CSS, so Popper.js
// (≈ 20 KB) is not needed in the main bundle.
const Ctx = createContext<{ isOpen: boolean; toggle: Toggle }>({ isOpen: false, toggle: () => {} })

export function Dropdown({
  isOpen,
  toggle,
  className = '',
  children,
}: {
  isOpen: boolean
  toggle: Toggle
  className?: string
  // accepted for compatibility with reactstrap; the menu always opens below
  direction?: 'down'
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!isOpen) return undefined
    const onDown = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) toggle(e)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') toggle(e)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [isOpen, toggle])
  return (
    <Ctx.Provider value={{ isOpen, toggle }}>
      <div ref={ref} className={`dropdown${isOpen ? ' show' : ''} ${className}`.trim()}>
        {children}
      </div>
    </Ctx.Provider>
  )
}

export function DropdownToggle({
  className = '',
  caret,
  disabled,
  title,
  children,
}: {
  className?: string
  caret?: boolean
  disabled?: boolean
  title?: string
  children: ReactNode
}) {
  const { isOpen, toggle } = useContext(Ctx)
  return (
    <button
      type="button"
      className={`btn btn-secondary${caret ? ' dropdown-toggle' : ''} ${className}`.trim()}
      aria-haspopup="true"
      aria-expanded={isOpen}
      disabled={disabled}
      title={title}
      onClick={toggle}
    >
      {children}
    </button>
  )
}

export function DropdownMenu({ className = '', end, children }: { className?: string; end?: boolean; children: ReactNode }) {
  const { isOpen } = useContext(Ctx)
  return (
    <div
      role="menu"
      className={`dropdown-menu${isOpen ? ' show' : ''}${end ? ' dropdown-menu-end' : ''} ${className}`.trim()}
      style={{ position: 'absolute', top: '100%', ...(end ? { right: 0 } : { left: 0 }), marginTop: 2 }}
    >
      {children}
    </div>
  )
}

export function DropdownItem({
  className = '',
  active,
  disabled,
  onClick,
  children,
}: {
  className?: string
  active?: boolean
  disabled?: boolean
  onClick?: (e: ReactMouseEvent<HTMLButtonElement>) => void
  children: ReactNode
}) {
  const { toggle } = useContext(Ctx)
  return (
    <button
      type="button"
      role="menuitem"
      className={`dropdown-item${active ? ' active' : ''} ${className}`.trim()}
      aria-current={active || undefined}
      disabled={disabled}
      onClick={(e) => {
        onClick?.(e)
        toggle(e)
      }}
    >
      {children}
    </button>
  )
}
