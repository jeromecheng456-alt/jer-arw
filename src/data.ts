export interface EventData {
  slug: string
  title: string
  place: string
  year: string
  /** city + IANA time zone for the live clock on the event wall */
  city: string
  tz: string
  /** base hue for placeholder photos */
  hue: number
  /** width / height of the placeholder cover (real covers use their own size) */
  aspect: number
}

// Each event also gets its own generated jazz tune: see STYLES in audio.ts (keyed by slug).
export const events: EventData[] = [
  { slug: 'japan', title: 'Japan', place: 'Tokyo · Kyoto', year: '2026', city: 'Kyoto', tz: 'Asia/Tokyo', hue: 350, aspect: 0.78 },
  { slug: 'korea', title: 'Korea', place: 'Seoul · Busan', year: '2026', city: 'Seoul', tz: 'Asia/Seoul', hue: 215, aspect: 1.42 },
  { slug: 'phuket', title: 'Phuket', place: 'Thailand', year: '2026', city: 'Phuket', tz: 'Asia/Bangkok', hue: 188, aspect: 0.82 },
  { slug: 'rinjani', title: 'Rinjani', place: 'Lombok, Indonesia', year: '2026', city: 'Lombok', tz: 'Asia/Makassar', hue: 28, aspect: 1.25 },
]
