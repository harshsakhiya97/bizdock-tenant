/**
 * Reports → Advance Courses / Prime Courses (Amiett): a sub-dropdown in the Reports menu, one item per course.
 * Each opens that course's own report (the same one as Reports → Other courses → any course).
 * `name` is the course's exact name in Courses (TagMango); Vision Board shows 2027 against 2026 (both courses).
 */
export type CourseMenuItem = { slug: string; label: string; name?: string; vision?: boolean }

export const ADVANCE_COURSES: CourseMenuItem[] = [
  { slug: 'ultimate-hooponopono', label: 'The Ultimate Ho’oponopono Masterclass', name: 'The Ultimate Ho’oponopono Masterclass' },
  { slug: 'nlp', label: 'Advanced NLP: Neuro-Linguistic Programming Masterclass', name: 'Advanced NLP: Neuro-Linguistic Programming Masterclass' },
  { slug: 'advance-hooponopono-masterclass', label: 'Advanced Ho`oponopono Masterclass', name: 'Advanced Ho`oponopono Masterclass' },
  { slug: 'art-of-money-manifestation', label: 'Advanced Art of Money Manifestation', name: 'Advanced Art of Money Manifestation' },
]

export const PRIME_COURSES: CourseMenuItem[] = [
  { slug: 'vision-board', label: 'Vision Board 2027: Manifest Anything You Want & Power of Vision Board', vision: true },
  { slug: 'panchkosha-shakti', label: 'Panchakosha Shakti - Awaken & Transform Your 5 Inner Layers', name: 'Panchakosha Shakti - Awaken & Transform Your 5 Inner Layers' },
  { slug: 'chakra', label: 'Manifest with Chakras', name: 'Manifest with Chakras' },
  { slug: 'atm', label: 'Any Time Meditation', name: 'Any Time Meditation' },
  { slug: 'attract-a-life-partner', label: 'How to Attract a Life Partner', name: 'How to Attract a Life Partner' },
  { slug: 'public-speaking', label: 'Master The Art of Public Speaking', name: 'Master The Art of Public Speaking' },
  { slug: 'peak-performance', label: 'Peak Performance Mastery: 10X Your Productivity', name: 'Peak Performance Mastery: 10X Your Productivity' },
]

export const COURSE_MENUS = {
  advance: { to: '/mgmt/advance', label: 'Advance Courses', items: ADVANCE_COURSES },
  prime: { to: '/mgmt/prime', label: 'Prime Courses', items: PRIME_COURSES },
} as const
