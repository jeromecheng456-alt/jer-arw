import { CanvasTexture, SRGBColorSpace } from 'three'

/** Description of a generated stand-in photo (used until real photos are added). */
export interface PH {
  hue: number
  aspect: number
  seed: number
  label: string
}

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let grain: HTMLCanvasElement | null = null
function grainTile() {
  if (grain) return grain
  grain = document.createElement('canvas')
  grain.width = grain.height = 160
  const g = grain.getContext('2d')!
  const d = g.createImageData(160, 160)
  for (let i = 0; i < d.data.length; i += 4) {
    const v = Math.random() * 255
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v
    d.data[i + 3] = 40
  }
  g.putImageData(d, 0, 0)
  return grain
}

/** Film-like landscape: gradient sky, sun glow, layered hills, grain. */
export function drawPlaceholder(p: PH, h: number): HTMLCanvasElement {
  const r = rng(p.seed * 9973 + p.hue * 31)
  const w = Math.round(h * p.aspect)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const hue = p.hue + (r() - 0.5) * 50

  const sky = g.createLinearGradient(0, 0, w * r(), h)
  sky.addColorStop(0, `hsl(${hue} ${45 + r() * 20}% ${68 + r() * 12}%)`)
  sky.addColorStop(0.6, `hsl(${hue + 20} 48% ${40 + r() * 12}%)`)
  sky.addColorStop(1, `hsl(${hue + 40} 42% 16%)`)
  g.fillStyle = sky
  g.fillRect(0, 0, w, h)

  const sx = w * (0.2 + r() * 0.6)
  const sy = h * (0.15 + r() * 0.35)
  const sun = g.createRadialGradient(sx, sy, 0, sx, sy, h * (0.4 + r() * 0.4))
  sun.addColorStop(0, 'rgba(255,240,220,0.6)')
  sun.addColorStop(1, 'rgba(255,240,220,0)')
  g.fillStyle = sun
  g.fillRect(0, 0, w, h)

  for (let L = 0; L < 3; L++) {
    const base = h * (0.55 + L * 0.13 + r() * 0.06)
    const amp = h * (0.03 + r() * 0.07)
    const f1 = 0.003 + r() * 0.009
    const f2 = 0.02 + r() * 0.03
    const ph = r() * 10
    g.fillStyle = `hsl(${hue + 40} 32% ${28 - L * 9}% / 0.88)`
    g.beginPath()
    g.moveTo(0, h)
    for (let x = 0; x <= w + 12; x += 12) {
      g.lineTo(x, base + Math.sin(x * f1 + ph) * amp + Math.sin(x * f2 + ph * 2) * amp * 0.15)
    }
    g.lineTo(w, h)
    g.fill()
  }

  g.globalCompositeOperation = 'overlay'
  g.fillStyle = g.createPattern(grainTile(), 'repeat')!
  g.fillRect(0, 0, w, h)
  g.globalCompositeOperation = 'source-over'

  g.fillStyle = 'rgba(255,255,255,0.75)'
  g.font = `${Math.max(10, Math.round(h * 0.022))}px "JetBrains Mono", monospace`
  g.fillText(p.label, h * 0.04, h * 0.955)
  return c
}

export function phTexture(p: PH): CanvasTexture {
  const t = new CanvasTexture(drawPlaceholder(p, 768))
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  return t
}

const urls = new Map<string, string>()
export function phURL(p: PH, h: number): string {
  const key = `${p.hue}|${p.seed}|${p.aspect}|${p.label}|${h}`
  let u = urls.get(key)
  if (!u) {
    u = drawPlaceholder(p, h).toDataURL('image/jpeg', 0.84)
    urls.set(key, u)
  }
  return u
}
