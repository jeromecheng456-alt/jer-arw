import gsap from 'gsap'
import { events, type EventData } from './data'
import { allOf, bestOf, src } from './content'
import { audio } from './audio'
import { rgbHover } from './rgb'
import type { Lightbox } from './lightbox'

export interface EventView {
  enter(): void
  destroy(): void
}

interface Ctx {
  reduced: boolean
  lightbox: Lightbox
}

const pad = (n: number) => String(n).padStart(2, '0')
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const mod = (a: number, n: number) => ((a % n) + n) % n

function shuffle<T>(arr: T[], seed: number): T[] {
  let a = seed >>> 0
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * Event page: an endless wall of equal portrait tiles with thin borders (after Cristina Gottardi's
 * "Paparazza"). A 3×3 hole in the middle frames the event's best shots, cycling slowly.
 * Drag, scroll/trackpad or arrow keys move through the space; it wraps forever.
 */
export function mountEvent(e: EventData, root: HTMLElement, c: Ctx): EventView {
  const best = bestOf(e)
  const all = [...best, ...allOf(e)]
  const next = events[(events.indexOf(e) + 1) % events.length]
  const order = shuffle(
    all.map((_, i) => i),
    e.slug.split('').reduce((h, ch) => h * 31 + ch.charCodeAt(0), 7),
  )

  const el = document.createElement('article')
  el.className = 'ev'
  el.innerHTML = `
    <div class="wall" aria-roledescription="photo wall" aria-label="${esc(e.title)} photos. Drag or use the arrow keys to move around.">
      <div class="wall-world"></div>
    </div>
    <div class="ev-bar">
      <p class="ev-bar-l"><span class="ev-name">${esc(e.title)}</span> · ${pad(all.length)} photos</p>
      <p class="ev-bar-c"><span class="hint-desktop">Drag or use the arrows to move around</span><span class="hint-touch">Drag to move around</span></p>
      <p class="ev-bar-r"><span class="ev-clock" aria-hidden="true"></span><a class="ev-next" href="#/${next.slug}">Next · ${esc(next.title)} →</a></p>
    </div>`
  root.replaceChildren(el)

  const wall = el.querySelector<HTMLElement>('.wall')!
  const world = el.querySelector<HTMLElement>('.wall-world')!
  const clock = el.querySelector<HTMLElement>('.ev-clock')!

  // ---- layout state
  let cw = 0, ch = 0, px = 0, py = 0, cols = 0, rows = 0, W = 0, H = 0, cc = 0, cr = 0, fw = 0, fh = 0
  let copies: HTMLElement[] = []
  let tiles: HTMLElement[] = []
  let feats: { imgs: HTMLImageElement[]; count: HTMLElement }[] = []
  let featIdx = 0
  // world offset: current (o), target (t), velocity (v)
  let ox = 0, oy = 0, tx = 0, ty = 0, vx = 0, vy = 0
  const dpr = Math.min(devicePixelRatio, 2)

  function build() {
    const frame = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--frame')) || 3
    cw = Math.round(Math.min(200, Math.max(110, innerWidth * 0.115)))
    ch = Math.round(cw * 1.5)
    px = cw + frame
    py = ch + frame
    cols = Math.max(9, Math.ceil(innerWidth / px) + 2) | 1 // odd so the hole is centred
    rows = Math.max(7, Math.ceil(innerHeight / py) + 2) | 1
    W = cols * px
    H = rows * py
    cc = (cols - 1) / 2
    cr = (rows - 1) / 2
    fw = Math.round(cw * 1.15)
    fh = Math.round(ch * 1.15)

    world.replaceChildren()
    copies = []
    tiles = []
    feats = []
    // four identical copies tile the plane; only copy 0 is focusable / read by screen readers
    for (let k = 0; k < 4; k++) {
      const copy = document.createElement('div')
      copy.className = 'wall-copy'
      copy.style.width = `${W}px`
      copy.style.height = `${H}px`
      if (k > 0) {
        copy.inert = true
        copy.setAttribute('aria-hidden', 'true')
      }
      let s = 0
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          if (Math.abs(col - cc) <= 1 && Math.abs(r - cr) <= 1) continue
          const i = order[s++ % order.length]
          const p = all[i]
          const b = document.createElement('button')
          b.type = 'button'
          b.className = 'wt'
          b.dataset.i = String(i)
          b.style.cssText = `left:${col * px}px;top:${r * py}px;width:${cw}px;height:${ch}px`
          b.setAttribute('aria-label', `Open ${p.alt}`)
          if (p.lqip) b.style.backgroundImage = `url(${p.lqip})`
          const img = new Image()
          img.alt = ''
          img.draggable = false
          img.decoding = 'async'
          img.src = src(p, Math.round(Math.max(cw, (ch * p.w) / p.h) * dpr))
          b.append(img)
          copy.append(b)
          tiles.push(b)
          rgbHover(img, c.reduced)
        }
      }
      const f = document.createElement('div')
      f.className = 'wf'
      f.style.cssText = `left:${cc * px + cw / 2 - fw / 2}px;top:${cr * py + ch / 2 - fh / 2 - 18}px;width:${fw}px`
      const titleTag = k === 0 ? 'h1' : 'p'
      f.innerHTML = `
        <button type="button" class="wf-btn" style="height:${fh}px" aria-label="Open highlight">
          <img class="wf-img on" alt="" draggable="false"><img class="wf-img" alt="" draggable="false">
        </button>
        <div class="wf-cap"><${titleTag} class="wf-title" tabindex="-1">${esc(e.title)}</${titleTag}><span>${esc(e.place)} · ${esc(e.year)}</span></div>
        <p class="wf-count">Best <span>${pad(featIdx + 1)}</span> / ${pad(best.length)}</p>`
      copy.append(f)
      feats.push({ imgs: [...f.querySelectorAll<HTMLImageElement>('.wf-img')], count: f.querySelector('.wf-count span')! })
      world.append(copy)
      copies.push(copy)
    }
    showFeature(featIdx, true)
    // start with the hole in the middle of the screen
    tx = ox = innerWidth / 2 - (cc * px + cw / 2)
    ty = oy = innerHeight / 2 - (cr * py + ch / 2)
    vx = vy = 0
    place()
    lastCell = cellKey()
  }

  function place() {
    const bx = mod(ox, W) - W
    const by = mod(oy, H) - H
    // keep the focusable copy (0) on the slot covering the screen centre
    const ci = innerWidth / 2 >= bx + W ? 1 : 0
    const cj = innerHeight / 2 >= by + H ? 1 : 0
    const slots = [[ci, cj], [1 - ci, cj], [ci, 1 - cj], [1 - ci, 1 - cj]]
    copies.forEach((cp, k) => {
      cp.style.transform = `translate3d(${bx + slots[k][0] * W}px, ${by + slots[k][1] * H}px, 0)`
    })
  }

  function showFeature(i: number, instant = false) {
    featIdx = i
    const p = best[i]
    const url = src(p, Math.round(Math.max(fw, (fh * p.w) / p.h) * dpr))
    for (const f of feats) {
      f.count.textContent = pad(i + 1)
      const cur = f.imgs.find((im) => im.classList.contains('on'))!
      const nxt = f.imgs.find((im) => im !== cur)!
      if (instant) {
        cur.src = url
        continue
      }
      nxt.src = url
      nxt.decode()
        .catch(() => {})
        .then(() => {
          nxt.classList.add('on')
          cur.classList.remove('on')
        })
    }
  }

  // ---- motion
  const cellKey = () => `${Math.floor(ox / px)},${Math.floor(oy / py)}`
  let lastCell = ''
  let lastTick = 0
  let scaled = false
  const drag = { on: false, x: 0, y: 0, moved: 0, t: 0 }

  const tick = () => {
    if (!drag.on) {
      tx += vx
      ty += vy
      vx *= 0.93
      vy *= 0.93
      if (Math.abs(vx) < 0.02) vx = 0
      if (Math.abs(vy) < 0.02) vy = 0
    }
    const k = c.reduced ? 1 : 0.14
    ox += (tx - ox) * k
    oy += (ty - oy) * k
    place()
    const cell = cellKey()
    if (cell !== lastCell) {
      const now = performance.now()
      if (now - lastTick > 85) {
        audio.tick(0.7) // soft ratchet as tiles pass
        lastTick = now
      }
      lastCell = cell
    }
  }

  const blocked = () => !!document.querySelector('dialog[open]')

  const onDown = (ev: PointerEvent) => {
    if (blocked() || (ev.pointerType === 'mouse' && ev.button !== 0)) return
    drag.on = true
    drag.x = ev.clientX
    drag.y = ev.clientY
    drag.moved = 0
    drag.t = performance.now()
    vx = vy = 0
    wall.classList.add('grabbing')
  }
  const onMove = (ev: PointerEvent) => {
    if (!drag.on) return
    const dx = ev.clientX - drag.x
    const dy = ev.clientY - drag.y
    drag.x = ev.clientX
    drag.y = ev.clientY
    drag.moved += Math.abs(dx) + Math.abs(dy)
    drag.t = performance.now()
    tx += dx
    ty += dy
    vx = Math.max(-60, Math.min(60, dx))
    vy = Math.max(-60, Math.min(60, dy))
    if (drag.moved > 6 && !scaled && !c.reduced) {
      scaled = true
      gsap.to(world, { scale: 0.965, duration: 0.5, ease: 'power3.out' })
    }
  }
  const onUp = () => {
    if (!drag.on) return
    drag.on = false
    wall.classList.remove('grabbing')
    if (performance.now() - drag.t > 80) vx = vy = 0 // held still before letting go: no fling
    if (scaled) {
      scaled = false
      gsap.to(world, { scale: 1, duration: 0.8, ease: 'power3.out' })
    }
  }
  const onClick = (ev: MouseEvent) => {
    if (ev.detail > 0 && drag.moved > 6) return // that was a drag, not a click
    const t = (ev.target as HTMLElement).closest<HTMLElement>('.wt, .wf-btn')
    if (!t) return
    if (t.classList.contains('wf-btn')) c.lightbox.open(all, featIdx, t.querySelector<HTMLImageElement>('.wf-img.on'))
    else c.lightbox.open(all, Number(t.dataset.i), t.querySelector('img'))
  }
  const onWheel = (ev: WheelEvent) => {
    ev.preventDefault()
    if (blocked()) return
    const k = ev.deltaMode === 1 ? 16 : 1
    tx -= ev.deltaX * k
    ty -= ev.deltaY * k
  }
  const onKey = (ev: KeyboardEvent) => {
    if (blocked() || (ev.target as HTMLElement).closest('input, textarea, select')) return
    const map: Record<string, [number, number]> = { ArrowLeft: [px, 0], ArrowRight: [-px, 0], ArrowUp: [0, py], ArrowDown: [0, -py] }
    const d = map[ev.key]
    if (!d) return
    ev.preventDefault()
    tx += d[0]
    ty += d[1]
  }
  // keyboard focus on a tile off-screen: bring it into view
  const onFocus = (ev: FocusEvent) => {
    const t = (ev.target as HTMLElement).closest<HTMLElement>('.wt, .wf-btn')
    if (!t) return
    const r = t.getBoundingClientRect()
    const m = 80
    if (r.left < m || r.right > innerWidth - m) tx += innerWidth / 2 - (r.left + r.width / 2)
    if (r.top < m || r.bottom > innerHeight - m) ty += innerHeight / 2 - (r.top + r.height / 2)
  }

  wall.addEventListener('pointerdown', onDown)
  addEventListener('pointermove', onMove)
  addEventListener('pointerup', onUp)
  addEventListener('pointercancel', onUp)
  wall.addEventListener('click', onClick)
  wall.addEventListener('wheel', onWheel, { passive: false })
  wall.addEventListener('focusin', onFocus)
  addEventListener('keydown', onKey)

  let rz = 0
  const onResize = () => {
    clearTimeout(rz)
    rz = window.setTimeout(build, 200)
  }
  addEventListener('resize', onResize)

  // ---- live local clock + slow highlight slideshow
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: e.tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  const paintClock = () => (clock.textContent = `${e.city} ${fmt.format(new Date())}`)
  paintClock()
  const clockT = window.setInterval(paintClock, 1000)
  const slideT = window.setInterval(() => {
    if (c.reduced || document.hidden || blocked()) return
    showFeature((featIdx + 1) % best.length)
  }, 5200)

  build()
  gsap.ticker.add(tick)

  return {
    enter() {
      if (c.reduced) return
      const mx = innerWidth / 2
      const my = innerHeight / 2
      gsap.fromTo(
        tiles,
        { opacity: 0, scale: 0.86 },
        {
          opacity: 1,
          scale: 1,
          duration: 0.9,
          ease: 'power3.out',
          delay: (_i: number, t: Element) => {
            const r = t.getBoundingClientRect()
            return Math.min(1.1, Math.hypot(r.left + r.width / 2 - mx, r.top + r.height / 2 - my) / 1300)
          },
        },
      )
      gsap.from(el.querySelectorAll('.wf'), { opacity: 0, y: 24, duration: 1.1, ease: 'power3.out', delay: 0.1 })
      gsap.from(el.querySelector('.ev-bar'), { yPercent: 100, duration: 0.8, ease: 'power3.out', delay: 0.4 })
    },
    destroy() {
      gsap.ticker.remove(tick)
      gsap.killTweensOf([world, ...tiles])
      clearInterval(clockT)
      clearInterval(slideT)
      clearTimeout(rz)
      removeEventListener('pointermove', onMove)
      removeEventListener('pointerup', onUp)
      removeEventListener('pointercancel', onUp)
      removeEventListener('keydown', onKey)
      removeEventListener('resize', onResize)
      root.replaceChildren()
    },
  }
}
