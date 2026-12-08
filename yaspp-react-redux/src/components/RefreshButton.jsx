import * as React from 'react'
import { Icon } from './Icon'
import { Button } from 'reactstrap'

export const RefreshButton = ({ onClick, disabled, isUpdating, state, className, title }) => {
  return (
    <Button
      type="button"
  className={className || "btn btn-secondary"}
      onClick={() => onClick(state)}
      disabled={disabled}
  title={title}
  aria-label={title}
    >
      <Icon icon="sync" spin={isUpdating} />
    </Button>
  )
}
