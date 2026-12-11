import { IconButton } from '../../components/IconButton'
import { useDispatch } from 'react-redux'
import { clearSeason } from '../../store/actions.ts'

export default function ClearSeasonButton({ league, year }: { league: string; year: number }) {
  const dispatch = useDispatch()
  return <IconButton icon="trash" label="Gespeicherte Daten dieser Saison löschen" handleClick={() => dispatch(clearSeason({ league, year }))} />
}
