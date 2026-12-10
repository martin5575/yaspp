import { Icon } from './Icon'
import { Button } from 'reactstrap'

export const IconButton = ({ icon, disabled, handleClick }: { icon: string; disabled?: boolean; handleClick?: () => void }) => {
  return (
    <Button color='link' onClick={handleClick} disabled={disabled}>
      <Icon icon={icon} />
    </Button>
  )
}
