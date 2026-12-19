import gsap from 'gsap'
import { events, type EventData } from './data'
import { allOf, bestOf, src, type Photo } from './content'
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
 * "Paparazza"). Drag, scroll/trackpad or arrow keys move through the space; it wraps forever.
 *
 * wall 'hover' (default): the wall is full. Hovering a photo grows a frame out from it that covers
 *   its 8 neighbours, with a caption under the photo. Opens with a quick flick through the best shots.
 * wall 'centre': a fixed 3×3 hole in the middle frames the best shots, cycling slowly.
 */
export function mountEvent(e: EventData, root: HTMLElement, c: Ctx): EventView {
  const hoverMode = (e.wall ?? 'hover') === 'hover'
  const best = bestOf(e)
  const all = [...best, ...allOf(e)]
  const next = events[(events.indexOf(e) + 1) % events.length]
  const order = shuffle(
    all.map((_, i) => i),
    e.slug.split('').reduce((h, ch) => h * 31 + ch.charCodeAt(0), 7),
  )

  const el = document.createElement('article')
  el.className = 'ev'
  el.dataset.wall = hoverMode ? 'hover' : 'centre'
  const name = hoverMode
    ? `<h1 class="ev-name" tabindex="-1">${esc(e.title)}</h1>`
    : `<span class="ev-name">${esc(e.title)}</span>`
  el.innerHTML = `
    <div class="wall" aria-roledescription="photo wall" aria-label="${esc(e.title)} photos. Drag or use the arrow keys to move around.">
      <div class="wall-world"></div>
    </div>
    <div class="ev-bar">
      <div class="ev-bar-l">${name} · ${pad(all.length)} photos</div>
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
  let centreTile: HTMLElement | null = null
  let feats: { imgs: HTMLImageElement[]; count: HTMLElement }[] = []
  let featIdx = 0
  // world offset: current (o), target (t), velocity (v)
  let ox = 0, oy = 0, tx = 0, ty = 0, vx = 0, vy = 0
  const dpr = Math.min(devicePixelRatio, 2)

  function build() {
    stopIntro()
    hov = hovMat = null
    const frame = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--frame')) || 3
    cw = Math.round(Math.min(200, Math.max(110, innerWidth * 0.115)))
    ch = Math.round(cw * 1.5)
    px = cw + frame
    py = ch + frame
    cols = Math.max(9, Math.ceil(innerWidth / px) + 2) | 1 // odd so the middle tile is centred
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
    centreTile = null
    // four identical copies tile the plane; only copy 0 is focusable / read by screen readers
    for (let k = 0; k < 4; k++) {
      const copy = document.createElement('div')
      copy.className = 'wall-copy'
      copy.style.width = `${W}px`
      copy.style.height = `${H}px`
      if (k > 0) copy.setAttribute('aria-hidden', 'true')
      let s = 0
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          if (!hoverMode && Math.abs(col - cc) <= 1 && Math.abs(r - cr) <= 1) continue
          const i = order[s++ % order.length]
          const p = all[i]
          const b = document.createElement('button')
          b.type = 'button'
          b.className = 'wt'
          b.dataset.i = String(i)
          b.dataset.r = String(r)
          b.dataset.c = String(col)
          b.style.cssText = `left:${col * px}px;top:${r * py}px;width:${cw}px;height:${ch}px`
          if (k > 0) b.tabIndex = -1 // still clickable, just not a tab stop
          else b.setAttribute('aria-label', `Open ${p.alt}`)
          if (p.lqip) b.style.backgroundImage = `url(${p.lqip})`
          const img = new Image()
          img.alt = ''
          img.draggable = false
          img.decoding = 'async'
          img.src = src(p, Math.round(Math.max(cw, (ch * p.w) / p.h) * dpr))
          b.append(img)
          copy.append(b)
          tiles.push(b)
          if (k === 0 && r === cr && col === cc) centreTile = b
          rgbHover(b, c.reduced) // on the tile: the img itself has pointer-events: none
        }
      }
      if (!hoverMode) {
        const f = document.createElement('div')
        f.className = 'wf'
        f.style.cssText = `left:${cc * px + cw / 2 - fw / 2}px;top:${cr * py + ch / 2 - fh / 2 - 18}px;width:${fw}px`
        const titleTag = k === 0 ? 'h1' : 'p'
        f.innerHTML = `
          <button type="button" class="wf-btn" style="height:${fh}px" aria-label="Open highlight"${k > 0 ? ' tabindex="-1"' : ''}>
            <img class="wf-img on" alt="" draggable="false"><img class="wf-img" alt="" draggable="false">
          </button>
          <div class="wf-cap"><${titleTag} class="wf-title" tabindex="-1">${esc(e.title)}</${titleTag}><span>${esc(e.place)} · ${esc(e.year)}</span></div>
          <p class="wf-count">Best <span>${pad(featIdx + 1)}</span> / ${pad(best.length)}</p>`
        copy.append(f)
        feats.push({ imgs: [...f.querySelectorAll<HTMLImageElement>('.wf-img')], count: f.querySelector('.wf-count span')! })
      }
      world.append(copy)
      copies.push(copy)
    }
    if (!hoverMode) showFeature(featIdx, true)
    // start with the middle tile (hover) / the hole (centre) in the middle of the screen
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

  // ---- hover frame: a mat grows out from the hovered photo over its 8 neighbours
  let hov: HTMLElement | null = null
  let hovMat: HTMLElement | null = null
  const pointer = { x: -1, y: -1, mouse: false, inside: false }
  const closed = () => `inset(${py}px ${px}px ${py}px ${px}px)` // mat clipped to the photo itself

  const BOX = 'left,top,width,height'
  /** The tile's normal place in its copy. */
  const baseRect = (t: HTMLElement) => ({ left: Number(t.dataset.c) * px, top: Number(t.dataset.r) * py, width: cw, height: ch })
  /** Where the hovered photo opens to: its real shape (uncropped), centred on its tile, kept inside the frame. */
  function openRect(t: HTMLElement, p: Photo) {
    const a = p.w / p.h
    let w = a > cw / ch ? ch * a : cw // landscape widens, tall phone shots grow taller
    let h = w / a
    const k = Math.min(1, (cw + 2 * px - 60) / w, (ch + 2 * py - 92) / h) // 30px side margin, room for the caption
    w = Math.round(w * k)
    h = Math.round(h * k)
    const b = baseRect(t)
    return { left: Math.round(b.left + cw / 2 - w / 2), top: Math.round(b.top + ch / 2 - h / 2), width: w, height: h }
  }

  function hoverOn(t: HTMLElement) {
    if (!hoverMode || introOn || t === hov) return
    const prev = hoverOff()
    const copy = t.parentElement!
    const r = Number(t.dataset.r)
    const col = Number(t.dataset.c)
    // the previous photo is under this frame: let it shrink back out of sight instead of popping
    if (prev && prev.parentElement === copy && Math.abs(Number(prev.dataset.r) - r) <= 1 && Math.abs(Number(prev.dataset.c) - col) <= 1) {
      prev.classList.remove('on')
    }
    const p = all[Number(t.dataset.i)]
    const o = openRect(t, p)
    const mx = col * px - px // frame's top-left in copy coords
    const my = r * py - py
    const m = document.createElement('div')
    m.className = 'wm'
    m.style.cssText = `left:${mx}px;top:${my}px;width:${cw + 2 * px}px;height:${ch + 2 * py}px`
    m.innerHTML = `<p class="wm-cap" style="left:${o.left - mx}px;top:${o.top + o.height - my + 8}px;max-width:${Math.max(cw + px - 16, o.width)}px"><span>${esc(e.title)} · ${esc(e.year)}</span><span>${esc(p.alt)}</span></p>`
    copy.append(m)
    copy.classList.add('has-mat')
    t.classList.add('on')
    hov = t
    hovMat = m
    const cap = m.firstElementChild as HTMLElement
    gsap.killTweensOf(t, BOX)
    if (c.reduced) {
      gsap.set(t, o)
      return
    }
    gsap.fromTo(m, { clipPath: closed() }, { clipPath: 'inset(0px 0px 0px 0px)', duration: 0.6, ease: 'power3.out' })
    gsap.to(t, { ...o, duration: 0.65, ease: 'power3.out' })
    gsap.fromTo(cap, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.45, delay: 0.25, ease: 'power2.out' })
  }

  /** Close the frame; returns the photo that was framed. */
  function hoverOff(): HTMLElement | null {
    const t = hov
    const m = hovMat
    if (!t || !m) return null
    hov = hovMat = null
    const done = () => {
      m.remove()
      if (hov !== t) t.classList.remove('on')
      const cp = t.parentElement
      if (cp && !cp.querySelector('.wm')) cp.classList.remove('has-mat')
    }
    gsap.killTweensOf(t, BOX)
    if (c.reduced) {
      gsap.set(t, baseRect(t))
      done()
      return t
    }
    const cap = m.firstElementChild as HTMLElement
    gsap.killTweensOf([m, cap])
    gsap.to(cap, { opacity: 0, duration: 0.15 })
    gsap.to(t, { ...baseRect(t), duration: 0.35, ease: 'power2.inOut' })
    gsap.to(m, { clipPath: closed(), duration: 0.35, ease: 'power2.inOut', onComplete: done })
    return t
  }

  /** After the wall stops moving, frame whatever photo is now under a resting mouse. */
  function recheck() {
    if (!hoverMode || !pointer.inside || !pointer.mouse || introOn || blocked()) return
    const hit = document.elementFromPoint(pointer.x, pointer.y) as HTMLElement | null
    if (!hit) return
    const t = hit.closest<HTMLElement>('.wt')
    if (t) hoverOn(t)
    else if (!hit.closest('.wm')) hoverOff()
  }

  // ---- intro (hover mode): one photo in the middle flicks through the best shots, settles onto
  // the middle tile, then the rest of the wall ripples out from it
  let introOn = false
  let introTl: gsap.core.Timeline | null = null
  let introBox: HTMLElement | null = null

  function stopIntro() {
    introTl?.kill()
    introTl = null
    introBox?.remove()
    introBox = null
    introOn = false
  }

  function rippleIn(skip?: HTMLElement | null) {
    const mx = innerWidth / 2
    const my = innerHeight / 2
    gsap.fromTo(
      tiles.filter((t) => t !== skip),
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
  }

  function intro() {
    const centre = centreTile
    if (!centre) return rippleIn()
    introOn = true
    gsap.set(tiles, { opacity: 0 })
    const w0 = Math.round(cw * 1.3)
    const h0 = Math.round(ch * 1.3)
    const box = document.createElement('div')
    box.className = 'wi'
    box.setAttribute('aria-hidden', 'true')
    box.style.cssText = `width:${w0}px;height:${h0}px;left:${innerWidth / 2 - w0 / 2}px;top:${innerHeight / 2 - h0 / 2}px`
    const seq = [...best.slice(0, 9), all[Number(centre.dataset.i)]]
    const imgs = seq.map((p) => {
      const im = new Image()
      im.alt = ''
      im.decoding = 'async'
      im.src = src(p, Math.round(Math.max(w0, (h0 * p.w) / p.h) * dpr))
      box.append(im)
      return im
    })
    el.append(box)
    introBox = box
    const step = 0.12
    const tl = gsap.timeline({
      onComplete: () => {
        stopIntro()
        recheck()
      },
    })
    imgs.forEach((im, i) =>
      tl.call(() => {
        imgs.forEach((x) => x.classList.toggle('on', x === im))
        if (i > 0) audio.tick(0.35)
      }, [], i * step),
    )
    tl.to(box, {
      width: cw,
      height: ch,
      left: innerWidth / 2 - cw / 2,
      top: innerHeight / 2 - ch / 2,
      duration: 0.75,
      ease: 'expo.inOut',
    }, imgs.length * step + 0.2)
    tl.set(centre, { opacity: 1 })
    tl.call(() => rippleIn(centre))
    tl.to(box, { opacity: 0, duration: 0.25 })
    introTl = tl
  }

  // ---- motion
  const cellKey = () => `${Math.floor(ox / px)},${Math.floor(oy / py)}`
  let lastCell = ''
  let lastTick = 0
  let scaled = false
  let moving = false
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
    if (hoverMode) {
      const speed = Math.abs(tx - ox) + Math.abs(ty - oy) + Math.abs(vx) + Math.abs(vy)
      if (speed > 8 && hov) hoverOff() // moving fast: drop the frame
      if (speed > 0.5) moving = true
      else if (moving && !drag.on) {
        moving = false
        recheck()
      }
    }
  }

  const blocked = () => !!document.querySelector('dialog[open]')

  const onDown = (ev: PointerEvent) => {
    if (blocked() || introOn || (ev.pointerType === 'mouse' && ev.button !== 0)) return
    drag.on = true
    drag.x = ev.clientX
    drag.y = ev.clientY
    drag.moved = 0
    drag.t = performance.now()
    vx = vy = 0
    wall.classList.add('grabbing')
  }
  const onMove = (ev: PointerEvent) => {
    pointer.x = ev.clientX
    pointer.y = ev.clientY
    pointer.mouse = ev.pointerType === 'mouse'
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
    if (drag.moved > 6) {
      hoverOff()
      if (!scaled && !c.reduced) {
        scaled = true
        gsap.to(world, { scale: 0.965, duration: 0.5, ease: 'power3.out' })
      }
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
    moving = true // re-frame the photo under the mouse once the wall settles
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
    if (blocked() || introOn) return
    const k = ev.deltaMode === 1 ? 16 : 1
    tx -= ev.deltaX * k
    ty -= ev.deltaY * k
  }
  const onKey = (ev: KeyboardEvent) => {
    if (blocked() || introOn || (ev.target as HTMLElement).closest('input, textarea, select')) return
    const map: Record<string, [number, number]> = { ArrowLeft: [px, 0], ArrowRight: [-px, 0], ArrowUp: [0, py], ArrowDown: [0, -py] }
    const d = map[ev.key]
    if (!d) return
    ev.preventDefault()
    tx += d[0]
    ty += d[1]
  }
  const onOver = (ev: PointerEvent) => {
    if (ev.pointerType !== 'mouse' || drag.on) return
    const t = (ev.target as HTMLElement).closest<HTMLElement>('.wt')
    if (t) hoverOn(t)
  }
  const onEnter = (ev: PointerEvent) => {
    pointer.inside = true
    pointer.mouse = ev.pointerType === 'mouse'
  }
  const onLeave = () => {
    pointer.inside = false
    hoverOff()
  }
  // keyboard focus on a tile off-screen: bring it into view (and frame it in hover mode)
  const onFocus = (ev: FocusEvent) => {
    const t = (ev.target as HTMLElement).closest<HTMLElement>('.wt, .wf-btn')
    if (!t) return
    const r = t.getBoundingClientRect()
    const m = 80
    if (r.left < m || r.right > innerWidth - m) tx += innerWidth / 2 - (r.left + r.width / 2)
    if (r.top < m || r.bottom > innerHeight - m) ty += innerHeight / 2 - (r.top + r.height / 2)
    if (t.classList.contains('wt') && t.matches(':focus-visible')) hoverOn(t)
  }
  const onBlur = (ev: FocusEvent) => {
    if (!wall.contains(ev.relatedTarget as Node | null) && !pointer.inside) hoverOff()
  }

  wall.addEventListener('pointerdown', onDown)
  addEventListener('pointermove', onMove)
  addEventListener('pointerup', onUp)
  addEventListener('pointercancel', onUp)
  wall.addEventListener('click', onClick)
  wall.addEventListener('wheel', onWheel, { passive: false })
  wall.addEventListener('focusin', onFocus)
  wall.addEventListener('focusout', onBlur)
  wall.addEventListener('pointerover', onOver)
  wall.addEventListener('pointerenter', onEnter)
  wall.addEventListener('pointerleave', onLeave)
  addEventListener('keydown', onKey)

  let rz = 0
  const onResize = () => {
    clearTimeout(rz)
    rz = window.setTimeout(build, 200)
  }
  addEventListener('resize', onResize)

  // ---- live local clock + slow highlight slideshow (centre mode)
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: e.tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  const paintClock = () => (clock.textContent = `${e.city} ${fmt.format(new Date())}`)
  paintClock()
  const clockT = window.setInterval(paintClock, 1000)
  const slideT = hoverMode
    ? 0
    : window.setInterval(() => {
        if (c.reduced || document.hidden || blocked()) return
        showFeature((featIdx + 1) % best.length)
      }, 5200)

  build()
  gsap.ticker.add(tick)

  return {
    enter() {
      if (c.reduced) return
      if (hoverMode) intro()
      else {
        rippleIn()
        gsap.from(el.querySelectorAll('.wf'), { opacity: 0, y: 24, duration: 1.1, ease: 'power3.out', delay: 0.1 })
      }
      gsap.from(el.querySelector('.ev-bar'), { yPercent: 100, duration: 0.8, ease: 'power3.out', delay: 0.4 })
    },
    destroy() {
      gsap.ticker.remove(tick)
      stopIntro()
      gsap.killTweensOf([world, ...tiles])
      if (hovMat) gsap.killTweensOf([hovMat, hovMat.firstElementChild!])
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
