import { IconButton } from '../../components/IconButton'
import { connect } from 'react-redux'
import { clearSeason } from '../../store/actions.ts'

const mapDispatchToProps = (dispatch, ownProps) => ({
  handleClick: () => {
    dispatch(clearSeason({ league: ownProps.league, year: ownProps.year }))
  },
})

const mapStateToProps = (state, ownProps) => ({
  icon: 'trash',
  disabled: false,
})

const ClearSeasonButton = connect(
  mapStateToProps,
  mapDispatchToProps
)(IconButton)
export default ClearSeasonButton
