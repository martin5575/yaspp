import { connect } from 'react-redux'
import { RefreshButton } from '../components/RefreshButton'
import { refreshMatchs } from '../actions/ActionBuilder'

const mapStateToProps = (state) => ({
  disabled: !!state.ui.isRefreshingMatchs,
  isUpdating: !!state.ui.isRefreshingMatchs,
})

const mapDispatchToProps = (dispatch) => ({
  onClick: () => dispatch(refreshMatchs()),
})

export const RefreshCurrentMatchDayButton = connect(
  mapStateToProps,
  mapDispatchToProps
)(RefreshButton)
