import { useDispatch, useSelector } from 'react-redux'
import { RefreshButton } from '../components/RefreshButton'
import { refreshMatchs } from '../store/actions.ts'
import type { AppDispatch } from '../store/index.ts'
import type { RootState } from '../store/types.ts'

export function RefreshCurrentMatchDayButton({ className, title }: { className?: string; title?: string }) {
  const state = useSelector((s: RootState) => s)
  const dispatch = useDispatch<AppDispatch>()
  const busy = !!state.ui.isRefreshingMatchs
  return (
    <RefreshButton
      className={className}
      title={title}
      state={state}
      disabled={busy}
      isUpdating={busy}
      onClick={() => dispatch(refreshMatchs())}
    />
  )
}
