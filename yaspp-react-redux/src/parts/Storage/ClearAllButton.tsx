import { IconButton } from '../../components/IconButton'
import { useDispatch } from 'react-redux'
import { clearAll } from '../../store/actions.ts'

export default function ClearAllButton() {
  const dispatch = useDispatch()
  return <IconButton icon="trash-all" label="Alle gespeicherten Daten löschen" handleClick={() => dispatch(clearAll())} />
}
