/**
 * Reports → Advance Courses / Prime Courses (Amiett): a sub-dropdown in the Reports menu, one item per course.
 * Each opens that course's own report (the same one as Reports → Other courses → any course).
 * `name` is the course's exact name in Courses (TagMango); Vision Board shows 2027 against 2026 (both courses).
 */
export type CourseMenuItem = { slug: string; label: string; name?: string; vision?: boolean }

export const ADVANCE_COURSES: CourseMenuItem[] = [
  { slug: 'ultimate-hooponopono', label: 'The Ultimate Ho’oponopono', name: 'The Ultimate Ho’oponopono Masterclass' },
  { slug: 'nlp', label: 'NLP', name: 'Advanced NLP: Neuro-Linguistic Programming Masterclass' },
  { slug: 'advance-hooponopono-masterclass', label: 'Advance Ho’oponopono Masterclass', name: 'Advanced Ho`oponopono Masterclass' },
  { slug: 'art-of-money-manifestation', label: 'Art of Money Manifestation', name: 'Advanced Art of Money Manifestation' },
]

export const PRIME_COURSES: CourseMenuItem[] = [
  { slug: 'vision-board', label: 'Vision Board', vision: true },
  { slug: 'panchkosha-shakti', label: 'Panchkosha Shakti', name: 'Panchakosha Shakti - Awaken & Transform Your 5 Inner Layers' },
  { slug: 'chakra', label: 'Chakra', name: 'Manifest with Chakras' },
  { slug: 'atm', label: 'ATM', name: 'Any Time Meditation' },
  { slug: 'attract-a-life-partner', label: 'Attract a Life Partner', name: 'How to Attract a Life Partner' },
  { slug: 'public-speaking', label: 'Public Speaking', name: 'Master The Art of Public Speaking' },
  { slug: 'peak-performance', label: 'Peak Performance', name: 'Peak Performance Mastery: 10X Your Productivity' },
]

export const COURSE_MENUS = {
  advance: { to: '/mgmt/advance', label: 'Advance Courses', items: ADVANCE_COURSES },
  prime: { to: '/mgmt/prime', label: 'Prime Courses', items: PRIME_COURSES },
} as const
