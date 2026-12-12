import { Sparkle, Sparkles, Sprout, Sun } from 'lucide-react'
import { useNavigate } from 'react-router'
import { GroupPage } from './GroupPage'
import { Panel } from './parts'

/** the reports kept inside Other courses (not in the menu): click one for its full report */
const INSIDE = [
  { to: '/mgmt/vision-board-2027', label: 'Vision Board', icon: Sparkle },
  { to: '/mgmt/magic-of-gratitude', label: 'Magic of Gratitude', icon: Sun },
  { to: '/mgmt/dark-meditation', label: 'Dark Meditation', icon: Sparkles },
  { to: '/mgmt/aadhyaa-shakti', label: 'Aadhyaa Shakti', icon: Sprout },
]
function Inside() {
  const nav = useNavigate()
  return (
    <div style={{ marginBottom: 16 }}>
      <Panel title="Reports in Other courses" hint="Click one for its full report">
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {INSIDE.map((r) => (
            <button key={r.to} type="button" className="btn btn-secondary" onClick={() => nav(r.to)}>
              <r.icon size={15} /> {r.label}
            </button>
          ))}
        </div>
      </Panel>
    </div>
  )
}

/** Other courses (Amiett, CEO view): every course without a report of its own. */
export function OtherCoursesPage() {
  return (
    <GroupPage
      group="other"
      title="Other courses"
      subtitle="Vision Board, Magic of Gratitude, Dark Meditation and Aadhyaa Shakti (their reports are below), and every other course without a report of its own. The table lists the other courses."
      unit="Course"
      byRevenue
      top={<Inside />}
    />
  )
}

export function DarkMeditationPage() {
  return <GroupPage group="dm" title="Dark Meditation" subtitle="The city events: who came, new or old, where they came from, what they bought later." unit="Event" />
}

export function AadhyaaShaktiPage() {
  return <GroupPage group="as" title="Aadhyaa Shakti" subtitle="The episodes: who came, new or old, where they came from, and how many went on to the main programs." unit="Episode" />
}

export function AdvancedPage() {
  return (
    <GroupPage
      group="adv"
      title="Advanced courses"
      subtitle="Advanced NLP, Advanced Law of Attraction, Advanced Ho'oponopono, NLP Decode, Advanced Art of Money Manifestation."
      unit="Course"
      byRevenue
    />
  )
}
