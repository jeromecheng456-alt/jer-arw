import { CanvasTexture, SRGBColorSpace } from 'three'
import type { EventData } from './data'

/** Draw a film-like placeholder so the ring looks real until photos arrive. */
export function placeholderTexture(e: EventData): CanvasTexture {
  const h = 768
  const w = Math.round(h * e.aspect)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, `hsl(${e.hue} 55% 72%)`)
  grad.addColorStop(0.55, `hsl(${e.hue + 18} 50% 46%)`)
  grad.addColorStop(1, `hsl(${e.hue + 40} 45% 18%)`)
  g.fillStyle = grad
  g.fillRect(0, 0, w, h)
  const glow = g.createRadialGradient(w * 0.7, h * 0.3, 0, w * 0.7, h * 0.3, h * 0.7)
  glow.addColorStop(0, 'rgba(255,240,220,0.55)')
  glow.addColorStop(1, 'rgba(255,240,220,0)')
  g.fillStyle = glow
  g.fillRect(0, 0, w, h)
  // horizon silhouette
  g.fillStyle = `hsl(${e.hue + 40} 40% 10% / 0.7)`
  g.beginPath()
  g.moveTo(0, h)
  for (let x = 0; x <= w; x += 16) g.lineTo(x, h * 0.72 + Math.sin(x * 0.012 + e.hue) * h * 0.07 + Math.sin(x * 0.04) * 10)
  g.lineTo(w, h)
  g.fill()
  // grain
  const img = g.getImageData(0, 0, w, h)
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 22
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n
  }
  g.putImageData(img, 0, 0)
  g.fillStyle = 'rgba(255,255,255,0.8)'
  g.font = `${Math.round(h * 0.022)}px "JetBrains Mono", monospace`
  g.fillText(`${e.title.toUpperCase()} · PLACEHOLDER`, h * 0.04, h * 0.96)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  return t
}
