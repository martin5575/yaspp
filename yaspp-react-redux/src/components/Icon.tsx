import { createElement, type CSSProperties } from 'react'
import {
  Bot, Calculator, CalendarDays, ChartColumn, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsDown,
  Copy, Flame, Football, House, Info, Percent, Play, RefreshCw, Scale, Shield, SlidersHorizontal, Target,
  Trash, Trash2, TrendingDown, Trophy, Zap, type IconNode,
} from 'lucide'
import './Icon.css'

// One icon set for the whole app: Lucide (zielbild-v3.md §3.5). The icons
// come as plain data (package `lucide`, no React runtime); only the icons
// listed here end up in the bundle.
const ICONS = {
  ball: Football,
  bot: Bot,
  calculator: Calculator,
  calendar: CalendarDays,
  chart: ChartColumn,
  check: Check,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevrons-down': ChevronsDown,
  copy: Copy,
  flame: Flame,
  house: House,
  info: Info,
  percent: Percent,
  play: Play,
  refresh: RefreshCw,
  scale: Scale,
  shield: Shield,
  sliders: SlidersHorizontal,
  target: Target,
  trash: Trash,
  'trash-all': Trash2,
  'trending-down': TrendingDown,
  trophy: Trophy,
  zap: Zap,
} satisfies Record<string, IconNode>

export type IconName = keyof typeof ICONS

export interface IconProps {
  icon: IconName
  size?: 'sm' | 'lg'
  color?: string
  spin?: boolean
  className?: string
  // accessible name; without it the icon is decorative (aria-hidden)
  title?: string
  style?: CSSProperties
}

export function Icon({ icon, size, color, spin, className = '', title, style }: IconProps) {
  const classes = ['icon', size ? `icon-${size}` : '', spin ? 'icon-spin' : '', className].filter(Boolean).join(' ')
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke={color || 'currentColor'}
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={classes}
      style={style}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      focusable="false"
    >
      {title && <title>{title}</title>}
      {ICONS[icon].map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
    </svg>
  )
}

export default Icon
