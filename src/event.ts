import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import type Lenis from 'lenis'
import { events, music, type EventData } from './data'
import { allOf, bestOf, src, srcset, textureOf, type Photo } from './content'
import { Ring } from './ring'
import { audio } from './audio'
import { rgbHover } from './rgb'
import type { Lightbox } from './lightbox'

export interface EventView {
  enter(): void
  destroy(): void
}

interface Ctx {
  lenis: Lenis
  reduced: boolean
  lightbox: Lightbox
}

const pad = (n: number) => String(n).padStart(2, '0')
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

function tile(p: Photo, label: string): { fig: HTMLElement; img: HTMLImageElement; btn: HTMLButtonElement } {
  const fig = document.createElement('figure')
  fig.className = 'tile'
  const btn = document.createElement('button')
  btn.className = 'tile-btn'
  btn.setAttribute('aria-label', label)
  const img = new Image()
  img.alt = p.alt
  img.width = p.w
  img.height = p.h
  img.loading = 'lazy'
  img.decoding = 'async'
  if (p.file) {
    img.srcset = srcset(p)
    img.sizes = '(min-width: 1100px) 20vw, (min-width: 760px) 28vw, 50vw'
    img.src = src(p, 640)
    if (p.lqip) fig.style.backgroundImage = `url(${p.lqip})`
  } else {
    img.src = src(p, 480)
  }
  btn.append(img)
  fig.append(btn)
  return { fig, img, btn }
}

/** Column masonry that keeps each photo's real aspect ratio (no cropping). */
function layout(wrap: HTMLElement, figs: HTMLElement[], photos: Photo[]) {
  const w = wrap.clientWidth
  const cols = w >= 1100 ? 4 : w >= 640 ? 3 : 2
  if (wrap.dataset.cols === String(cols)) return
  wrap.dataset.cols = String(cols)
  const colEls = Array.from({ length: cols }, () => {
    const c = document.createElement('div')
    c.className = 'col'
    return c
  })
  wrap.replaceChildren(...colEls)
  const heights = new Array(cols).fill(0)
  figs.forEach((f, i) => {
    const k = heights.indexOf(Math.min(...heights))
    colEls[k].append(f)
    heights[k] += photos[i].h / photos[i].w
  })
}

export async function mountEvent(e: EventData, root: HTMLElement, c: Ctx): Promise<EventView> {
  const best = bestOf(e)
  const rest = allOf(e)
  const all = [...best, ...rest]
  const next = events[(events.indexOf(e) + 1) % events.length]
  const n = best.length

  const el = document.createElement('article')
  el.className = 'ev'
  el.innerHTML = `
    <section class="ev-hero" aria-label="${esc(e.title)} highlights">
      <p class="meta">${esc(e.place)} · ${esc(e.year)}</p>
      <div class="title"><h1 tabindex="-1">${esc(e.title)}</h1></div>
      <canvas class="ring-canvas" aria-hidden="true"></canvas>
      <p class="ev-count" aria-hidden="true"><span class="ev-cur">01</span> / ${pad(n)}</p>
      <p class="hint">Scroll to turn · click a photo to view</p>
      <ul class="sr-only">${best.map((p, i) => `<li><button type="button" data-i="${i}">View highlight ${i + 1}: ${esc(p.alt)}</button></li>`).join('')}</ul>
    </section>
    ${
      rest.length
        ? `<section class="ev-more" aria-labelledby="more-h">
      <header class="ev-more-head"><h2 id="more-h">More from ${esc(e.title)}</h2><p>${pad(rest.length)} photos</p></header>
      <div class="masonry"></div>
    </section>`
        : ''
    }
    <footer class="ev-next">
      <a href="#/${next.slug}"><span class="kicker">Next event</span><span class="ev-next-title">${esc(next.title)}</span></a>
      <div class="ev-foot"><span>© ${new Date().getFullYear()} jer.arw</span><a href="${music.url}" target="_blank" rel="noopener">${esc(music.credit)}</a></div>
    </footer>`
  root.replaceChildren(el)

  const hero = el.querySelector<HTMLElement>('.ev-hero')!
  const cur = el.querySelector<HTMLElement>('.ev-cur')!
  const textures = await Promise.all(best.map((p) => textureOf(p)))

  let st: ScrollTrigger | null = null
  const seek = (i: number) => {
    if (!st) return
    c.lenis.scrollTo(st.start + (i / (n - 1)) * (st.end - st.start), { duration: 1.1 })
  }

  let quiet = true
  const ring = new Ring({
    canvas: el.querySelector('canvas')!,
    items: best.map((p, i) => ({ aspect: p.w / p.h, texture: textures[i] })),
    mode: 'scroll',
    view: 9.2,
    reduced: c.reduced,
    onActive: (i) => {
      cur.textContent = pad(i + 1)
      if (!quiet) audio.tick()
    },
    onSelect: (i, front) => (front ? c.lightbox.open(all, i) : seek(i)),
  })
  quiet = false

  el.querySelectorAll<HTMLButtonElement>('.sr-only button').forEach((b) =>
    b.addEventListener('click', () => c.lightbox.open(all, Number(b.dataset.i))),
  )

  // masonry of the remaining photos
  const wrap = el.querySelector<HTMLElement>('.masonry')
  const figs: HTMLElement[] = []
  if (wrap) {
    rest.forEach((p, j) => {
      const t = tile(p, `Open photo ${j + 1} of ${rest.length}`)
      t.btn.addEventListener('click', () => c.lightbox.open(all, n + j, t.img))
      rgbHover(t.img, c.reduced)
      figs.push(t.fig)
    })
    layout(wrap, figs, rest)
  }
  let rz = 0
  const onResize = () => {
    clearTimeout(rz)
    rz = window.setTimeout(() => {
      if (!wrap) return
      const before = wrap.dataset.cols
      layout(wrap, figs, rest)
      if (wrap.dataset.cols !== before) ScrollTrigger.refresh()
    }, 150)
  }
  addEventListener('resize', onResize)

  const gctx = gsap.context(() => {
    // pin the ring while scrolling turns it through every highlight
    st = ScrollTrigger.create({
      trigger: hero,
      start: 'top top',
      end: () => `+=${innerHeight * 0.5 * (n - 1)}`,
      pin: true,
      scrub: true,
      invalidateOnRefresh: true,
      onUpdate: (self) => ring.setProgress(self.progress),
    })
    if (!c.reduced && figs.length) {
      gsap.set(figs, { opacity: 0, y: 40 })
      ScrollTrigger.batch(figs, {
        start: 'top 95%',
        once: true,
        onEnter: (b) => gsap.to(b, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.06 }),
      })
      gsap.from(el.querySelector('.ev-more-head'), {
        opacity: 0,
        y: 30,
        duration: 1,
        ease: 'power3.out',
        scrollTrigger: { trigger: el.querySelector('.ev-more'), start: 'top 85%' },
      })
    }
  }, el)

  // settle on the nearest highlight when scrolling stops inside the pinned range
  let snapT = 0
  const off = c.lenis.on('scroll', () => {
    clearTimeout(snapT)
    snapT = window.setTimeout(() => {
      if (!st || !st.isActive || n < 2) return
      const p = Math.round(st.progress * (n - 1)) / (n - 1)
      const y = st.start + p * (st.end - st.start)
      if (Math.abs(y - window.scrollY) > 2) c.lenis.scrollTo(y, { duration: 0.7 })
    }, 160)
  })

  return {
    enter() {
      ring.intro()
      if (c.reduced) return
      gsap.from([el.querySelector('.title h1'), el.querySelector('.meta')], {
        yPercent: 30,
        opacity: 0,
        duration: 1.1,
        ease: 'power3.out',
        stagger: 0.08,
      })
    },
    destroy() {
      clearTimeout(snapT)
      clearTimeout(rz)
      off()
      removeEventListener('resize', onResize)
      gctx.revert()
      ring.dispose()
      root.replaceChildren()
    },
  }
}
