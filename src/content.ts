import { SRGBColorSpace, TextureLoader, type Texture } from 'three'
import manifest from './photos.json'
import type { EventData } from './data'
import { phTexture, phURL, type PH } from './placeholder'

/** A photo: either a real processed image (file + sizes) or a generated placeholder (ph). */
export interface Photo {
  w: number
  h: number
  alt: string
  /** path under public/ without the "-<size>.webp" suffix, e.g. photos/japan/best/03 */
  file?: string
  sizes?: number[]
  /** tiny blurred preview as a data URI */
  lqip?: string
  ph?: PH
  /** position from order.json; without it the wall is shuffled */
  n?: number
}

interface ManifestEvent {
  cover?: Photo
  best: Photo[]
  all: Photo[]
}

// src/photos.json is written by `npm run photos`. Empty = placeholders everywhere.
const M = manifest as unknown as Record<string, ManifestEvent>
const BASE = import.meta.env.BASE_URL

const BEST_ASPECTS = [0.75, 1.5, 0.8, 1.33, 0.67, 1.5, 0.8, 1.25, 0.75, 1.4]
const ALL_ASPECTS = [0.67, 1.5, 0.8, 1.33, 0.75, 0.75, 1.5, 1, 0.8, 1.25, 0.67, 1.5]

function placeholder(e: EventData, seed: number, aspect: number, label: string, alt: string): Photo {
  const h = 1000
  return { w: Math.round(h * aspect), h, alt, ph: { hue: e.hue, aspect, seed, label } }
}

export function coverOf(e: EventData): Photo {
  const m = M[e.slug]
  return m?.cover ?? m?.best[0] ?? placeholder(e, 0, e.aspect, `${e.title.toUpperCase()} · COVER`, `${e.title} cover (placeholder)`)
}

export function bestOf(e: EventData): Photo[] {
  const m = M[e.slug]
  if (m?.best.length) return m.best
  return BEST_ASPECTS.map((a, i) =>
    placeholder(e, i + 1, a, `${e.title.toUpperCase()} · BEST ${String(i + 1).padStart(2, '0')}`, `${e.title} highlight ${i + 1} (placeholder)`),
  )
}

export function allOf(e: EventData): Photo[] {
  const m = M[e.slug]
  if (m) return m.all
  return Array.from({ length: 24 }, (_, i) => {
    const a = ALL_ASPECTS[i % ALL_ASPECTS.length]
    return placeholder(e, 100 + i, a, `${e.title.toUpperCase()} · ${String(i + 1).padStart(2, '0')}`, `${e.title} photo ${i + 1} (placeholder)`)
  })
}

/** URL for a photo at (at least) the given CSS-pixel width. */
export function src(p: Photo, width: number): string {
  if (p.file && p.sizes?.length) {
    const s = p.sizes.find((x) => x >= width) ?? p.sizes[p.sizes.length - 1]
    return `${BASE}${p.file}-${s}.webp`
  }
  return phURL(p.ph!, Math.min(1400, Math.round(width / (p.w / p.h))))
}

/** Best-quality file, for the photo viewer. */
export function fullSrc(p: Photo): string {
  return p.file ? `${BASE}${p.file}-full.jpg` : src(p, 1400)
}

export function srcset(p: Photo): string {
  return (p.sizes ?? []).map((s) => `${BASE}${p.file}-${s}.webp ${s}w`).join(', ')
}

const loader = new TextureLoader()
export function textureOf(p: Photo, width = 1280): Promise<Texture> {
  if (!p.file) return Promise.resolve(phTexture(p.ph!))
  return loader
    .loadAsync(src(p, width))
    .then((t) => {
      t.colorSpace = SRGBColorSpace
      t.anisotropy = 4
      return t
    })
    .catch(() => phTexture({ hue: 30, aspect: p.w / p.h, seed: 1, label: 'MISSING PHOTO' }))
}
