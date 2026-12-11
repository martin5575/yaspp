import { Suspense, type ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

// Navbar views (agents, simulator, single match) are separate chunks. Until a
// chunk has loaded, its button is shown disabled.
export function LazyTrigger({ icon, className, title, children }: { icon: IconName; className?: string; title: string; children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <button type="button" className={className} disabled title={title} aria-label={title}>
          <Icon icon={icon} />
        </button>
      }
    >
      {children}
    </Suspense>
  )
}

export default LazyTrigger
