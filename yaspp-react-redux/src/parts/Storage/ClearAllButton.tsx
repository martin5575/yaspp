import { IconButton } from '../../components/IconButton'
import { useDispatch } from 'react-redux'
import { clearAll } from '../../store/actions.ts'

export default function ClearAllButton() {
  const dispatch = useDispatch()
  return <IconButton icon="trash-alt" handleClick={() => dispatch(clearAll())} />
}
