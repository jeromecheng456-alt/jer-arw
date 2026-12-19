export interface EventData {
  slug: string
  title: string
  place: string
  year: string
  hue: number
  /** width / height of the cover photo */
  aspect: number
  cover?: string
}

// Placeholder data. Replace `cover` with a real photo path once photos are picked.
export const events: EventData[] = [
  { slug: 'japan',   title: 'Japan',   place: 'Tokyo · Kyoto',    year: '2026', hue: 350, aspect: 0.78 },
  { slug: 'korea',   title: 'Korea',   place: 'Seoul · Busan',    year: '2026', hue: 215, aspect: 1.42 },
  { slug: 'phuket',  title: 'Phuket',  place: 'Thailand',         year: '2026', hue: 188, aspect: 0.82 },
  { slug: 'rinjani', title: 'Rinjani', place: 'Lombok, Indonesia', year: '2026', hue: 28,  aspect: 1.25 },
]
