import type { RootState } from '../store/types.ts'
import { Icon } from './Icon'
import { Button } from 'reactstrap'

export interface StateButtonProps {
  onClick: (state: RootState) => void
  disabled?: boolean
  state: RootState
  className?: string
  title?: string
}

export const RefreshButton = ({ onClick, disabled, isUpdating, state, className, title }: StateButtonProps & { isUpdating?: boolean }) => {
  return (
    <Button
      type="button"
  className={className || "btn btn-secondary"}
      onClick={() => onClick(state)}
      disabled={disabled}
  title={title}
  aria-label={title}
    >
      <Icon icon="refresh" spin={isUpdating} />
    </Button>
  )
}
