export interface EventData {
  slug: string
  title: string
  place: string
  year: string
  /** base hue for placeholder photos */
  hue: number
  /** width / height of the placeholder cover (real covers use their own size) */
  aspect: number
}

export const events: EventData[] = [
  { slug: 'japan', title: 'Japan', place: 'Tokyo · Kyoto', year: '2026', hue: 350, aspect: 0.78 },
  { slug: 'korea', title: 'Korea', place: 'Seoul · Busan', year: '2026', hue: 215, aspect: 1.42 },
  { slug: 'phuket', title: 'Phuket', place: 'Thailand', year: '2026', hue: 188, aspect: 0.82 },
  { slug: 'rinjani', title: 'Rinjani', place: 'Lombok, Indonesia', year: '2026', hue: 28, aspect: 1.25 },
]

/** Ambient tracks live in public/audio/<key>.mp3 (key = 'home' or an event slug). */
export const music = {
  credit: 'Music: Kevin MacLeod (incompetech.com) · CC BY 4.0',
  url: 'https://incompetech.com',
  tracks: {
    home: 'Gymnopédie No. 1',
    japan: 'Meditation Impromptu 01',
    korea: 'Dreamer',
    phuket: 'Bathed in the Light',
    rinjani: 'Healing',
  } as Record<string, string>,
}
