import { useSearchParams } from 'react-router'
import { KraSetupPage } from './KraSetupPage'
import { TeamsPage } from './TeamsPage'

/** Teams & Roles: the teams and the roles with their KRAs, on one page with a toggle. */
export function TeamsRolesPage() {
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'roles' ? 'roles' : 'teams'
  return (
    <>
      <div className="perf-tabs">
        <div className="seg" role="tablist" aria-label="Teams & Roles">
          <button type="button" role="tab" aria-selected={view === 'teams'} className={view === 'teams' ? 'is-active' : undefined} onClick={() => setParams({}, { replace: true })}>
            Teams
          </button>
          <button type="button" role="tab" aria-selected={view === 'roles'} className={view === 'roles' ? 'is-active' : undefined} onClick={() => setParams({ view: 'roles' }, { replace: true })}>
            Roles &amp; KRAs
          </button>
        </div>
      </div>
      {view === 'roles' ? <KraSetupPage /> : <TeamsPage />}
    </>
  )
}
