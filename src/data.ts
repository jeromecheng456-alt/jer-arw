export interface EventData {
  slug: string
  title: string
  place: string
  year: string
  /** optional: city + IANA time zone for the live clock on the event wall (no clock without both) */
  city?: string
  tz?: string
  /** base hue for placeholder photos */
  hue: number
  /** width / height of the placeholder cover (real covers use their own size) */
  aspect: number
  /**
   * Photo wall style.
   * 'hover' (default): full wall; hovering a photo grows a frame round it that covers its 8 neighbours
   *   (Cristina Gottardi's Paparazza).
   * 'centre': the older version, a fixed frame in the middle of the wall cycling through the best shots.
   */
  wall?: 'hover' | 'centre'
}

// Each event also gets its own generated jazz tune: see STYLES in audio.ts (keyed by slug; no entry = home tune).
// To give an event the older fixed centre frame, add  wall: 'centre'  to its line below.
export const events: EventData[] = [
  { slug: 'travel', title: 'Travel', place: '', year: '', hue: 28, aspect: 0.67 },
  { slug: 'daniel-caesar', title: 'Daniel Caesar', place: '', year: '', hue: 40, aspect: 0.56 },
]
