import { connect } from 'react-redux'
import './Footer.css'
import { getSelectedMatchs, getLatestUpdate } from '../store/selectors.ts'
import { formatUpdateDate } from '../utils/dates.ts'
import type { RootState } from '../store/types.ts'

const mapStateToProps = (state: RootState) => ({
  lastUpdate: getLatestUpdate(getSelectedMatchs(state)),
})

const commitSha = import.meta.env.REACT_APP_COMMIT_SHA
const buildDate = import.meta.env.REACT_APP_BUILD_DATE

const AboutInfo = () => {
  if (!commitSha && !buildDate) return null
  const shortSha = commitSha ? commitSha.slice(0, 7) : null
  const formattedDate = buildDate
    ? new Date(buildDate).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
    : null
  return (
    <div className="col text-center">
      <small className="text-muted">
        {shortSha && (
          <>
            build{' '}
            <a
              href={`https://github.com/martin5575/yaspp/commit/${commitSha}`}
              target="_blank"
              rel="noreferrer"
            >
              {shortSha}
            </a>
          </>
        )}
        {shortSha && formattedDate && ' · '}
        {formattedDate}
      </small>
    </div>
  )
}

const FooterTemplate = ({ lastUpdate }: { lastUpdate: string | undefined }) => (
  <footer>
    <hr />
    <div className="container-fluid">
    <div className="row">
      <div className="col">
        <small>
          <i>aktualisiert</i> {formatUpdateDate(lastUpdate)}
        </small>
      </div>
      <AboutInfo />
      <div className="col text-end">
        <small>
          <i>
            powered by <a href="https://www.openligadb.de">Openliga DB</a>
          </i>
        </small>
      </div>
    </div>
    </div>
  </footer>
)

const Footer = connect(mapStateToProps)(FooterTemplate)
export default Footer
