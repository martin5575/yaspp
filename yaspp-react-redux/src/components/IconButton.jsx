import * as React from 'react'
import { Icon } from './Icon'
import { Button } from 'reactstrap'

export const IconButton = ({ icon, disabled, handleClick }) => {
  return (
    <Button color='link' onClick={handleClick} disabled={disabled}>
      <Icon icon={icon} />
    </Button>
  )
}
