import gsap from 'gsap'
import { src, type Photo } from './content'
import { audio } from './audio'

const pad = (n: number) => String(n).padStart(2, '0')

/** Full-screen photo viewer on a native <dialog> (focus trap + Esc for free). */
export class Lightbox {
  private dlg: HTMLDialogElement
  private bg: HTMLElement
  private img: HTMLImageElement
  private alt: HTMLElement
  private count: HTMLElement
  private chrome: HTMLElement[]
  private list: Photo[] = []
  private i = 0
  private from: HTMLElement | null = null
  private reduced: boolean
  private hooks: { open(): void; close(): void }
  private sx = 0
  private closing = false

  constructor(dlg: HTMLDialogElement, reduced: boolean, hooks: { open(): void; close(): void }) {
    this.dlg = dlg
    this.reduced = reduced
    this.hooks = hooks
    this.bg = dlg.querySelector('.lb-bg')!
    this.img = dlg.querySelector('.lb-img')!
    this.alt = dlg.querySelector('.lb-alt')!
    this.count = dlg.querySelector('.lb-count')!
    this.chrome = [...dlg.querySelectorAll<HTMLElement>('.lb-btn, .lb-cap')]
    dlg.querySelector('.lb-prev')!.addEventListener('click', () => this.go(-1))
    dlg.querySelector('.lb-next')!.addEventListener('click', () => this.go(1))
    dlg.querySelector('.lb-close')!.addEventListener('click', () => this.close())
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault()
      this.close()
    })
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') this.go(1)
      else if (e.key === 'ArrowLeft') this.go(-1)
    })
    dlg.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).classList.contains('lb-stage')) this.close()
    })
    dlg.addEventListener('pointerdown', (e) => (this.sx = e.clientX))
    dlg.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'mouse' && Math.abs(e.clientX - this.sx) > 50) this.go(e.clientX < this.sx ? 1 : -1)
    })
    addEventListener('resize', () => this.dlg.open && this.fit())
  }

  private fit() {
    const p = this.list[this.i]
    const mw = innerWidth * (innerWidth < 700 ? 0.94 : 0.8)
    const mh = innerHeight * 0.78
    const s = Math.min(mw / p.w, mh / p.h)
    this.img.style.width = `${Math.round(p.w * s)}px`
    this.img.style.height = `${Math.round(p.h * s)}px`
  }

  private load(thumb?: string) {
    const p = this.list[this.i]
    const idx = this.i
    this.img.alt = p.alt
    this.alt.textContent = p.alt
    this.count.textContent = `${pad(idx + 1)} / ${pad(this.list.length)}`
    this.fit()
    const want = src(p, Math.min(2048, Math.round(parseFloat(this.img.style.width) * devicePixelRatio)))
    if (!thumb) {
      this.img.src = want
      return
    }
    this.img.src = thumb
    const hi = new Image()
    hi.src = want
    hi.decode()
      .then(() => {
        if (this.i === idx && this.dlg.open) this.img.src = want
      })
      .catch(() => {})
  }

  open(list: Photo[], i: number, from?: HTMLImageElement | null) {
    if (this.dlg.open) return
    this.list = list
    this.i = i
    this.from = from ?? null
    this.closing = false
    this.load(from ? from.currentSrc || from.src : undefined)
    this.dlg.showModal()
    this.hooks.open()
    audio.shutter()
    if (this.reduced) return
    gsap.fromTo(this.bg, { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'power2.out' })
    gsap.fromTo(this.chrome, { opacity: 0 }, { opacity: 1, duration: 0.5, delay: 0.35 })
    if (from) {
      const a = from.getBoundingClientRect()
      const b = this.img.getBoundingClientRect()
      gsap.fromTo(
        this.img,
        { x: a.left + a.width / 2 - (b.left + b.width / 2), y: a.top + a.height / 2 - (b.top + b.height / 2), scale: a.width / b.width, opacity: 1 },
        { x: 0, y: 0, scale: 1, duration: 0.85, ease: 'expo.out' },
      )
    } else {
      gsap.fromTo(this.img, { scale: 0.9, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.7, ease: 'power3.out' })
    }
  }

  private go(dir: 1 | -1) {
    const n = this.list.length
    this.i = (this.i + dir + n) % n
    audio.tick()
    if (this.reduced) return this.load()
    gsap
      .timeline()
      .to(this.img, { x: -dir * 30, opacity: 0, duration: 0.18, ease: 'power2.in' })
      .add(() => this.load())
      .fromTo(this.img, { x: dir * 30, opacity: 0 }, { x: 0, opacity: 1, duration: 0.45, ease: 'power3.out' })
  }

  /** Close without animation (used when the route changes underneath). */
  closeNow() {
    if (!this.dlg.open) return
    gsap.killTweensOf([this.img, this.bg, ...this.chrome])
    this.dlg.close()
    this.hooks.close()
  }

  close() {
    if (this.closing || !this.dlg.open) return
    this.closing = true
    const done = () => {
      this.dlg.close()
      gsap.set([this.img, this.bg, ...this.chrome], { clearProps: 'transform,opacity' })
      this.hooks.close()
      this.from?.closest('button')?.focus({ preventScroll: true })
    }
    if (this.reduced) return done()
    gsap.to([this.img, ...this.chrome], { opacity: 0, scale: 0.97, duration: 0.3, ease: 'power2.in' })
    gsap.to(this.bg, { opacity: 0, duration: 0.4, delay: 0.05, onComplete: done })
  }
}
