import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import { events, music } from './data'
import { coverOf, textureOf } from './content'
import { Ring } from './ring'
import { audio } from './audio'
import { Lightbox } from './lightbox'
import { mountEvent, type EventView } from './event'
import { cover, reveal } from './curtain'
import { runLoader } from './loader'
import './style.css'

gsap.registerPlugin(ScrollTrigger)
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const html = document.documentElement

// ---- smooth scroll (event pages only; home is a fixed stage)
const lenis = new Lenis({ lerp: reduced ? 1 : 0.1, smoothWheel: !reduced })
lenis.on('scroll', ScrollTrigger.update)
gsap.ticker.add((t) => lenis.raf(t * 1000))
gsap.ticker.lagSmoothing(0)
lenis.stop()

// ---- theme toggle
const themeBtn = $<HTMLButtonElement>('#theme')
function paintTheme() {
  const dark = html.dataset.theme === 'dark'
  themeBtn.querySelector('.ctl-state')!.textContent = dark ? 'Dark' : 'Light'
  themeBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode')
}
themeBtn.addEventListener('click', () => {
  html.dataset.theme = html.dataset.theme === 'dark' ? 'light' : 'dark'
  try {
    localStorage.setItem('theme', html.dataset.theme)
  } catch {
    /* private mode */
  }
  paintTheme()
  audio.tick()
})
paintTheme()

// ---- sound toggle + now playing
const soundBtn = $<HTMLButtonElement>('#sound')
const now = $('#now')
function paintSound() {
  soundBtn.setAttribute('aria-pressed', String(audio.on))
  soundBtn.setAttribute('aria-label', audio.on ? 'Turn sound off' : 'Turn sound on')
  soundBtn.querySelector('.ctl-state')!.textContent = audio.on ? 'On' : 'Off'
  const name = music.tracks[audio.track]
  now.textContent = audio.on && name ? `♪ ${name}` : ''
}
soundBtn.addEventListener('click', () => {
  audio.enable(!audio.on)
  audio.tick()
})
audio.onChange(paintSound)
paintSound()

// ---- state
let hero: Ring
let mode: 'home' | 'event' = 'home'
let view: EventView | null = null
let current: string | null = null
let busy = false
let pending = false
let quiet = true
const homeEl = $('#home')
const eventRoot = $('#event-root')
function setMode(m: 'home' | 'event') {
  mode = m
  html.dataset.mode = m
}
setMode('home')

// ---- table of contents (middle-left)
const tocList = $('#toc-list')
const tocItems = events.map((e, i) => {
  const li = document.createElement('li')
  const b = document.createElement('button')
  b.type = 'button'
  b.innerHTML = `<span class="toc-n">${String(i + 1).padStart(2, '0')}</span><span class="toc-t">${e.title}</span>`
  b.addEventListener('click', () => {
    if (mode === 'home') hero?.goTo(i)
    else location.hash = `#/${e.slug}`
  })
  li.append(b)
  tocList.append(li)
  return b
})
function markToc(i: number) {
  tocItems.forEach((b, j) => {
    b.classList.toggle('on', j === i)
    if (j === i) b.setAttribute('aria-current', 'true')
    else b.removeAttribute('aria-current')
  })
}

// ---- home title swap
const titleEl = $('#title')
const metaEl = $('#meta')
function setTitle(i: number) {
  markToc(i)
  const e = events[i]
  const apply = () => {
    titleEl.textContent = e.title
    metaEl.textContent = `${e.place} · ${e.year}`
  }
  if (quiet || reduced) return apply()
  audio.shutter(0.75)
  gsap
    .timeline()
    .to([titleEl, metaEl], { yPercent: -18, opacity: 0, duration: 0.22, ease: 'power2.in' })
    .add(apply)
    .fromTo([titleEl, metaEl], { yPercent: 18, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.45, ease: 'power3.out' })
}

// ---- lightbox
const lightbox = new Lightbox($<HTMLDialogElement>('#lightbox'), reduced, {
  open: () => lenis.stop(),
  close: () => {
    if (mode === 'event') lenis.start()
  },
})

// ---- router (#/japan etc. — works on any static host, no rewrites needed)
function slugFromHash() {
  return location.hash.replace(/^#\/?/, '')
}

async function route(first = false) {
  if (busy) {
    pending = true
    return
  }
  const ev = events.find((e) => e.slug === slugFromHash()) ?? null
  const key = ev ? ev.slug : ''
  if (!first && key === current) return
  busy = true
  try {
    lightbox.closeNow()
    if (!first) {
      if (mode === 'home' && ev) {
        audio.shutter()
        await Promise.all([hero.dive(), cover(ev.title, { reduced, delay: 0.25 })])
      } else {
        await cover(ev ? ev.title : 'jer.arw', { reduced, script: !ev })
      }
    }
    view?.destroy()
    view = null
    audio.setTrack(key || 'home')

    if (ev) {
      hero.pause()
      homeEl.hidden = true
      setMode('event')
      view = await mountEvent(ev, eventRoot, { lenis, reduced, lightbox })
      window.scrollTo(0, 0)
      lenis.scrollTo(0, { immediate: true, force: true })
      lenis.start()
      ScrollTrigger.refresh()
      markToc(events.indexOf(ev))
      document.title = `${ev.title} — jer.arw`
    } else {
      homeEl.hidden = false
      setMode('home')
      window.scrollTo(0, 0)
      lenis.scrollTo(0, { immediate: true, force: true })
      lenis.stop()
      hero.resetView()
      hero.resume()
      quiet = true
      const idx = events.findIndex((e) => e.slug === current)
      hero.goTo(idx >= 0 ? idx : hero.index, true)
      markToc(hero.index)
      quiet = false
      document.title = 'jer.arw — photography'
    }
    current = key

    const enter = () => {
      if (view) return view.enter()
      hero.intro()
      if (!reduced) gsap.from([metaEl, titleEl], { yPercent: 30, opacity: 0, duration: 1.1, ease: 'power3.out', stagger: 0.08 })
    }
    if (first) enter()
    else {
      const r = reveal(reduced)
      gsap.delayedCall(0.3, enter)
      await r
    }
    if (ev) eventRoot.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })
  } finally {
    busy = false
  }
  if (pending) {
    pending = false
    void route()
  }
}
addEventListener('hashchange', () => void route())

// ---- boot: preload covers → choose sound → intro
const coverTex = events.map((e) => textureOf(coverOf(e)))
audio.setTrack(slugFromHash() && events.some((e) => e.slug === slugFromHash()) ? slugFromHash() : 'home')

void runLoader([document.fonts.ready, ...coverTex], reduced, (sound) => audio.enable(sound)).then(async () => {
  const textures = await Promise.all(coverTex)
  hero = new Ring({
    canvas: $<HTMLCanvasElement>('#ring'),
    items: events.map((e, i) => {
      const c = coverOf(e)
      return { aspect: c.w / c.h, texture: textures[i] }
    }),
    mode: 'free',
    reduced,
    onActive: setTitle,
    onSelect: (i, front) => {
      if (front) location.hash = `#/${events[i].slug}`
    },
  })
  quiet = false
  if (!reduced) gsap.from('.toc li, .bar > *', { opacity: 0, y: -8, stagger: 0.05, duration: 0.8, ease: 'power3.out' })
  await route(true)
})
