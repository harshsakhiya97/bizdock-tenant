import { Navigate, useParams } from 'react-router'
import { ProductPage, ProductPageByTm } from './ProductPage'

import { COURSE_MENUS } from './courseMenuList'

/** /mgmt/advance/<slug> and /mgmt/prime/<slug> */
export function CourseMenuPage({ group }: { group: keyof typeof COURSE_MENUS }) {
  const { slug } = useParams()
  const m = COURSE_MENUS[group]
  const c = m.items.find((x) => x.slug === slug)
  if (!c) return <Navigate to={`${m.to}/${m.items[0].slug}`} replace />
  if (c.vision)
    return <ProductPageByTm key={c.slug} tm="6afbf0c68f63f600c9a43050" title="Vision Board" label="Vision Board 2027" prev={{ tm: '69423e18a4446e7bbb493e8d', label: 'Vision Board 2026' }} />
  return <ProductPage key={c.slug} name={c.name!} title={c.label} />
}
