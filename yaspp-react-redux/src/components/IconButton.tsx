import { Icon, type IconName } from './Icon'
import { Button } from 'reactstrap'

export const IconButton = ({ icon, label, disabled, handleClick }: { icon: IconName; label: string; disabled?: boolean; handleClick?: () => void }) => {
  return (
    <Button color='link' onClick={handleClick} disabled={disabled} title={label} aria-label={label}>
      <Icon icon={icon} />
    </Button>
  )
}
