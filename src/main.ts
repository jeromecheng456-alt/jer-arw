import gsap from 'gsap'
import { events } from './data'
import { placeholderTexture } from './placeholder'
import { Ring } from './ring'
import { sound } from './sound'
import './style.css'

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const html = document.documentElement

// ---- theme + sound toggles
const themeBtn = $<HTMLButtonElement>('#theme')
const soundBtn = $<HTMLButtonElement>('#sound')
function paintTheme() {
  const dark = html.dataset.theme === 'dark'
  themeBtn.querySelector('.ctl-state')!.textContent = dark ? 'Dark' : 'Light'
  themeBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode')
}
themeBtn.addEventListener('click', () => {
  html.dataset.theme = html.dataset.theme === 'dark' ? 'light' : 'dark'
  try { localStorage.setItem('theme', html.dataset.theme) } catch { /* private mode */ }
  paintTheme(); sound.tick()
})
paintTheme()
soundBtn.addEventListener('click', () => {
  const next = !sound.on
  sound.set(next)
  soundBtn.setAttribute('aria-pressed', String(next))
  soundBtn.setAttribute('aria-label', next ? 'Sound on' : 'Sound off')
  soundBtn.querySelector('.ctl-state')!.textContent = next ? 'On' : 'Off'
  if (next) sound.tick()
})

// ---- table of contents (middle-left)
const tocList = $('#toc-list')
const tocItems = events.map((e, i) => {
  const li = document.createElement('li')
  const b = document.createElement('button')
  b.innerHTML = `<span class="toc-n">0${i + 1}</span><span class="toc-t">${e.title}</span>`
  b.addEventListener('click', () => ring.goTo(i))
  li.append(b)
  tocList.append(li)
  return b
})

// ---- title swap
const titleEl = $('#title'), metaEl = $('#meta')
let first = true
function setTitle(i: number) {
  const e = events[i]
  tocItems.forEach((b, j) => { b.classList.toggle('on', j === i); if (j === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current') })
  const apply = () => { titleEl.textContent = e.title; metaEl.textContent = `${e.place} · ${e.year}` }
  if (first || reduced) { apply(); first = false; return }
  sound.tick()
  gsap.timeline()
    .to([titleEl, metaEl], { yPercent: -18, opacity: 0, duration: 0.25, ease: 'power2.in' })
    .add(apply)
    .fromTo([titleEl, metaEl], { yPercent: 18, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.45, ease: 'power3.out' })
}

// ---- ring
const toast = $('#toast')
const ring = new Ring({
  canvas: $<HTMLCanvasElement>('#ring'),
  events,
  textures: events.map(placeholderTexture),
  reduced,
  onActive: setTitle,
  onTick: () => sound.whoosh(),
  onSelect: (i) => {
    sound.shutter()
    toast.textContent = `${events[i].title} — event page comes in the next step`
    gsap.fromTo(toast, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.4, yoyo: true, repeat: 1, repeatDelay: 1.6 })
  },
})

// ---- intro
if (!reduced) {
  gsap.from('.logo', { opacity: 0, y: -10, duration: 1, delay: 0.1 })
  gsap.from('.toc li', { opacity: 0, x: -14, stagger: 0.07, duration: 0.7, delay: 0.4 })
  gsap.from('#ring', { opacity: 0, scale: 0.92, duration: 1.4, ease: 'power3.out' })
}
