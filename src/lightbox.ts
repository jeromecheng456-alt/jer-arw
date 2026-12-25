import gsap from 'gsap'
import { fullSrc, src, type Photo } from './content'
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
  private sx = 0
  private closing = false
  /** full-quality images of the current photo and its neighbours, loaded ahead so arrows feel instant */
  private ahead = new Map<Photo, { el: HTMLImageElement; ready: boolean; done: Promise<void> }>()

  constructor(dlg: HTMLDialogElement, reduced: boolean) {
    this.dlg = dlg
    this.reduced = reduced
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

  /** Start loading a photo's full-quality file (once). */
  private fetch(p: Photo) {
    let a = this.ahead.get(p)
    if (!a) {
      const el = new Image()
      el.src = fullSrc(p)
      const entry = { el, ready: false, done: Promise.resolve() }
      entry.done = el.decode().then(
        () => void (entry.ready = true),
        () => void this.ahead.delete(p), // failed: try again next time
      )
      this.ahead.set(p, (a = entry))
    }
    return a
  }

  /** Load the photos either side; forget the ones further away. */
  private fetchNear(dir: 1 | -1) {
    const n = this.list.length
    const near = [0, dir, -dir, 2 * dir].map((d) => this.list[(((this.i + d) % n) + n) % n])
    for (const p of [...this.ahead.keys()]) if (!near.includes(p)) this.ahead.delete(p)
    near.forEach((p) => this.fetch(p))
  }

  /**
   * Show the current photo. Each photo gets its own <img>: reusing one would stretch the old photo
   * into the new one's shape until the new file arrives.
   */
  private load(dir: 1 | -1 = 1, thumb?: string) {
    const p = this.list[this.i]
    const full = this.fetch(p)
    const el = full.ready ? full.el : new Image()
    if (!full.ready) {
      if (p.lqip) el.style.background = `center / cover url("${p.lqip}")`
      el.src = thumb ?? src(p, 640) // small copy, normally already loaded by the wall
    }
    el.className = 'lb-img'
    el.decoding = 'sync'
    el.alt = p.alt
    gsap.killTweensOf([this.img, el])
    gsap.set(el, { clearProps: 'transform,opacity' })
    this.img.replaceWith(el)
    this.img = el
    this.alt.textContent = p.alt
    this.count.textContent = `${pad(this.i + 1)} / ${pad(this.list.length)}`
    this.fit()
    void full.done.then(() => {
      if (this.img !== el || !this.dlg.open) return
      if (full.ready && el !== full.el) el.src = full.el.src
      this.fetchNear(dir)
    })
  }

  open(list: Photo[], i: number, from?: HTMLImageElement | null) {
    if (this.dlg.open) return
    this.list = list
    this.i = i
    this.from = from ?? null
    this.closing = false
    this.dlg.showModal()
    this.load(1, from ? from.currentSrc || from.src : undefined)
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
    if (n < 2 || this.closing) return
    this.i = (this.i + dir + n) % n
    audio.tick()
    this.load(dir)
    if (!this.reduced) gsap.fromTo(this.img, { x: dir * 30, opacity: 0 }, { x: 0, opacity: 1, duration: 0.35, ease: 'power3.out' })
  }

  /** Close without animation (used when the route changes underneath). */
  closeNow() {
    if (!this.dlg.open) return
    gsap.killTweensOf([this.img, this.bg, ...this.chrome])
    this.dlg.close()
  }

  close() {
    if (this.closing || !this.dlg.open) return
    this.closing = true
    const done = () => {
      this.dlg.close()
      gsap.set([this.img, this.bg, ...this.chrome], { clearProps: 'transform,opacity' })
      this.from?.closest('button')?.focus({ preventScroll: true })
    }
    if (this.reduced) return done()
    gsap.to([this.img, ...this.chrome], { opacity: 0, scale: 0.97, duration: 0.3, ease: 'power2.in' })
    gsap.to(this.bg, { opacity: 0, duration: 0.4, delay: 0.05, onComplete: done })
  }
}
