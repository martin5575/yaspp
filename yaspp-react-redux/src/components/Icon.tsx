import type { CSSProperties } from 'react'
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons'
import {
  faSync,
  faSlidersH,
  faTrashAlt,
  faTrash,
  faCaretLeft,
  faCaretRight,
  faCaretDown,
  faFutbol,
  faAngleDoubleDown,
  faInfo,
  faInfoCircle,
  faPercentage,
  faEllipsisV,
  faEllipsisH,
  faBars,
  faColumns,
  faTable,
  faRobot,
  faChartBar,
  faCopy,
  faCheck,
} from '@fortawesome/free-solid-svg-icons'
import './Icon.css'

// Font Awesome icon data rendered as a plain inline SVG. Replaces
// @fortawesome/fontawesome-svg-core + react-fontawesome (≈ 40 KB) in the
// main bundle. Only the icons listed here are available.
const ICONS: Record<string, IconDefinition> = Object.fromEntries(
  [
    faSync, faSlidersH, faTrashAlt, faTrash, faCaretLeft, faCaretRight, faCaretDown, faFutbol,
    faAngleDoubleDown, faInfo, faInfoCircle, faPercentage, faEllipsisV, faEllipsisH, faBars,
    faColumns, faTable, faRobot, faChartBar, faCopy, faCheck,
  ].map((d) => [d.iconName, d])
)

export interface IconProps {
  icon: string
  size?: string
  color?: string
  spin?: boolean
  className?: string
  title?: string
  style?: CSSProperties
}

export function Icon({ icon, size, color, spin, className = '', title, style }: IconProps) {
  const def = ICONS[icon]
  if (!def) {
    if (import.meta.env?.DEV) console.warn(`Icon "${icon}" fehlt in components/Icon.tsx`)
    return null
  }
  const [width, height, , , path] = def.icon
  const classes = ['svg-inline--fa', size ? `fa-${size}` : '', spin ? 'fa-spin' : '', className].filter(Boolean).join(' ')
  return (
    <svg
      className={classes}
      viewBox={`0 0 ${width} ${height}`}
      style={{ width: `${width / height}em`, ...style }}
      aria-hidden={title ? undefined : 'true'}
      role={title ? 'img' : undefined}
      focusable="false"
      xmlns="http://www.w3.org/2000/svg"
    >
      {title && <title>{title}</title>}
      {(Array.isArray(path) ? path : [path]).map((d, i) => (
        <path key={i} fill={color || 'currentColor'} d={d} />
      ))}
    </svg>
  )
}

export default Icon
