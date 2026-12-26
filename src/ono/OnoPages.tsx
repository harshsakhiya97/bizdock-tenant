import { ExternalLink } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { PageHead } from '@/components/ui'
import { Data, Listen, PublicBrands, Rates, Setup } from './pages/index.js'
import { Shadow } from './Shadow'
import './login'

const API = '/oi-panel'
const SiteLink = () => (
  <a className="btn btn-outline" href="/ono-in" target="_blank" rel="noreferrer">
    <ExternalLink size={16} /> Open the site
  </a>
)

/** Public Brands: every brand of the site's Brand research, with its creators and reels */
export function PublicBrandsPage() {
  return (
    <>
      <PageHead title="Public Brands" subtitle="Every brand shown on the public site, its creators and their reels." actions={<SiteLink />} />
      <Shadow>
        <PublicBrands adm={API} />
      </Shadow>
    </>
  )
}

/** Listening: what people say in public about the watchlists */
export function ListeningPage() {
  const { can } = useAuth()
  return (
    <>
      <PageHead title="Listening" subtitle="What people say in public: news, YouTube, Instagram, X and more." />
      <Shadow>
        <Listen base={API} admin={can('listening', 'edit')} />
      </Shadow>
    </>
  )
}

/** Creator Rates: the team's own rate of a creator wins over the estimate shown on the site */
export function CreatorRatesPage() {
  const { can } = useAuth()
  return (
    <>
      <PageHead title="Creator Rates" subtitle="The rate a post shown on the site: your own rate, or the estimate." actions={<SiteLink />} />
      <Shadow>
        <Rates adm={API} canEdit={can('creator_rates', 'edit')} />
      </Shadow>
    </>
  )
}

/** Category Rates: rupees for one view in each category, used for the estimates */
export function CategoryRatesPage() {
  return (
    <>
      <PageHead title="Category Rates" subtitle="Rupees for one view in each category, used for every estimated rate." />
      <Shadow>
        <Setup adm={API} isAdmin={false} />
      </Shadow>
    </>
  )
}

/** Creators & Data: the creators on the public site and the reading of their numbers */
export function CreatorsDataPage() {
  return (
    <>
      <PageHead title="Creators & Data" subtitle="The creators on the public site, and how their numbers are read." actions={<SiteLink />} />
      <Shadow>
        <Data adm={API} isAdmin={false} boss />
      </Shadow>
    </>
  )
}
