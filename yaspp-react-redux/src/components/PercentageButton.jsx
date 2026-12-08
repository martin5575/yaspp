import * as React from 'react'
import { Icon } from './Icon'
import { Button } from 'reactstrap'

export const PercentageButton = ({ onClick, disabled, state, className, title }) => {
  return (
    <Button
      type="button"
  className={className || "btn btn-secondary"}
      data-toggle="button"
      aria-pressed={state.ui.showPercentage}
      onClick={() => onClick(state)}
      disabled={disabled}
  title={title}
  aria-label={title}
    >
      <Icon icon="percentage" />
    </Button>
  )
}

