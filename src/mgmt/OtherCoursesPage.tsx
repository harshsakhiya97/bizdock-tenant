import { GroupPage } from './GroupPage'

/** Other courses (Amiett, CEO view): every course without a report of its own. */
export function OtherCoursesPage() {
  return (
    <GroupPage
      group="other"
      title="Other courses"
      subtitle="Every course without a report of its own (not Sampann Sadhana (with 21 Days), Magic of Gratitude, MAA, Inner Circle, Vision Board, Dark Meditation, Aadhyaa Shakti or the Advanced courses)."
      unit="Course"
      byRevenue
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
      subtitle="Advanced NLP, Advanced Law of Attraction, Advanced Ho'oponopono, The Manifest Anything Method, NLP Decode, Advanced Art of Money Manifestation."
      unit="Course"
      byRevenue
    />
  )
}
