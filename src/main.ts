import gsap from 'gsap'
import { events } from './data'
import { bestOf, coverOf, textureOf } from './content'
import { Ring } from './ring'
import { audio } from './audio'
import { Lightbox } from './lightbox'
import { mountEvent, type EventView } from './event'
import { cover, reveal } from './curtain'
import { runLoader } from './loader'
import './style.css'

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const html = document.documentElement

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
  now.textContent = audio.on ? `♪ ${audio.trackName} · live generative jazz` : ''
}
soundBtn.addEventListener('click', () => {
  audio.enable(!audio.on)
  audio.tick()
})
audio.onChange(paintSound)
paintSound()

// ---- home wheel cards: one cover per event; with a single event, its cover + best shots instead
const cards =
  events.length > 1
    ? events.map((e, i) => ({ ev: i, photo: coverOf(e) }))
    : [...new Set([coverOf(events[0]), ...bestOf(events[0])])].map((photo) => ({ ev: 0, photo }))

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
    if (mode === 'home' && events.length > 1) hero?.goTo(i)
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

// ---- home title swap + corner brackets round the front card (after eugenetkv.com)
const titleEl = $('#title')
const metaEl = $('#meta')
const yearEl = $('#year')
const countEl = $('#count')
const frameEl = $('#rf')
const pad2 = (n: number) => String(n).padStart(2, '0')
function sizeFrame(i: number) {
  if (!hero) return
  const s = hero.frontSize(i)
  // on the section so the brackets and the title (placed beside the card) both read them
  const stage = frameEl.parentElement!
  stage.style.setProperty('--w', `${Math.round(s.w)}px`)
  stage.style.setProperty('--h', `${Math.round(s.h)}px`)
}
/** Size the name to fill the space beside the front card (or under it on narrow screens). */
function fitTitle() {
  const s = hero ? hero.frontSize(hero.index) : { w: 320, h: 420 }
  const narrow = innerWidth <= 760
  const right = titleEl.parentElement!.getBoundingClientRect().right // fixed edge; the left one animates
  const avail = narrow ? innerWidth * 0.86 : right - (innerWidth / 2 + s.w / 2 + 60)
  titleEl.style.fontSize = '100px'
  const at100 = titleEl.getBoundingClientRect().width
  const fs = Math.min((100 * avail) / at100, narrow ? 72 : Math.min(240, s.h * 0.42))
  titleEl.style.fontSize = `${Math.max(narrow ? 32 : 44, Math.floor(fs))}px`
}
addEventListener('resize', () => {
  if (!hero) return
  sizeFrame(hero.index)
  fitTitle()
})
// the name follows the front card as it leans toward the mouse (on the wrapper: the h1 has its own swap tweens)
const titleBox = titleEl.parentElement!
gsap.ticker.add(() => {
  if (!hero || homeEl.hidden) return
  const d = hero.drift()
  titleBox.style.transform = `translate3d(${d.x.toFixed(1)}px, ${d.y.toFixed(1)}px, 0)`
})
function setTitle(i: number, dir: 1 | -1 = 1) {
  const e = events[cards[i].ev]
  markToc(cards[i].ev)
  sizeFrame(i)
  // same event as before (single-event wheel): only the counter changes
  const labels = titleEl.textContent === e.title ? [countEl] : [titleEl, metaEl, yearEl, countEl]
  const apply = () => {
    titleEl.textContent = e.title
    metaEl.textContent = e.place
    yearEl.textContent = e.year
    countEl.textContent = `${pad2(i + 1)} / ${pad2(cards.length)}`
    fitTitle()
  }
  if (quiet) return apply()
  audio.tick()
  if (reduced) return apply()
  // scrolling down: the old name leaves upward and the new one rises from below (reverse going up)
  gsap
    .timeline()
    .to(labels, { yPercent: -18 * dir, opacity: 0, duration: 0.22, ease: 'power2.in' })
    .add(apply)
    .fromTo(labels, { yPercent: 18 * dir, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.45, ease: 'power3.out' })
}

// ---- lightbox
const lightbox = new Lightbox($<HTMLDialogElement>('#lightbox'), reduced)

// ---- router (#/travel etc. — works on any static host, no rewrites needed)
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
        homeEl.classList.add('diving')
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
      view = mountEvent(ev, eventRoot, { reduced, lightbox })
      markToc(events.indexOf(ev))
      document.title = `${ev.title} — jer.arw`
    } else {
      homeEl.hidden = false
      homeEl.classList.remove('diving')
      setMode('home')
      hero.resetView()
      hero.resume()
      quiet = true
      const idx = events.length > 1 ? events.findIndex((e) => e.slug === current) : -1
      hero.goTo(idx >= 0 ? idx : hero.index, true)
      markToc(cards[hero.index].ev)
      quiet = false
      document.title = 'jer.arw — photography'
    }
    current = key

    const enter = () => {
      if (view) return view.enter()
      hero.intro()
      if (reduced) return
      gsap.from(titleEl, { yPercent: 30, opacity: 0, duration: 1.1, ease: 'power3.out' })
      gsap.fromTo(frameEl, { opacity: 0, scale: 1.12 }, { opacity: 1, scale: 1, duration: 1.3, delay: 0.6, ease: 'expo.out' })
    }
    if (first) enter()
    else {
      const r = reveal(reduced)
      gsap.delayedCall(0.3, enter)
      await r
    }
    if (ev) eventRoot.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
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
const coverTex = cards.map((c) => textureOf(c.photo))
audio.setTrack(slugFromHash() && events.some((e) => e.slug === slugFromHash()) ? slugFromHash() : 'home')

void runLoader([document.fonts.ready, ...coverTex], reduced, (sound) => audio.enable(sound)).then(async () => {
  const textures = await Promise.all(coverTex)
  hero = new Ring({
    canvas: $<HTMLCanvasElement>('#ring'),
    items: cards.map(({ photo }, i) => ({ aspect: photo.w / photo.h, texture: textures[i] })),
    reduced,
    onActive: setTitle,
    onSelect: (i, front) => {
      if (front) location.hash = `#/${events[cards[i].ev].slug}`
    },
  })
  sizeFrame(hero.index)
  fitTitle()
  quiet = false
  if (!reduced) gsap.from('.toc li, .bar > *', { opacity: 0, y: -8, stagger: 0.05, duration: 0.8, ease: 'power3.out' })
  await route(true)
})
