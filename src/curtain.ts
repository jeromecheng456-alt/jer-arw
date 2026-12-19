import gsap from 'gsap'

const el = () => document.getElementById('curtain')!
const label = () => el().querySelector<HTMLElement>('.curtain-title')!

/** Wipe a full-screen panel up from the bottom, showing the destination title. */
export function cover(text: string, o: { reduced: boolean; script?: boolean; delay?: number }): Promise<void> {
  return new Promise((res) => {
    const c = el()
    const t = label()
    t.textContent = text
    c.classList.toggle('script', !!o.script)
    if (o.reduced) {
      gsap.fromTo(c, { opacity: 0, clipPath: 'inset(0% 0 0% 0)' }, { opacity: 1, duration: 0.25, onComplete: () => res() })
      return
    }
    gsap
      .timeline({ delay: o.delay ?? 0, onComplete: () => res() })
      .fromTo(c, { clipPath: 'inset(100% 0 0% 0)', opacity: 1 }, { clipPath: 'inset(0% 0 0% 0)', duration: 0.8, ease: 'expo.inOut' })
      .fromTo(t, { yPercent: 60, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.6, ease: 'power3.out' }, '-=0.35')
  })
}

/** Continue the wipe upward to uncover the new page. */
export function reveal(reduced: boolean): Promise<void> {
  return new Promise((res) => {
    const c = el()
    if (reduced) {
      gsap.to(c, { opacity: 0, duration: 0.25, onComplete: () => res() })
      return
    }
    gsap
      .timeline({ onComplete: () => res() })
      .to(label(), { yPercent: -40, opacity: 0, duration: 0.35, ease: 'power2.in' })
      .to(c, { clipPath: 'inset(0% 0 100% 0)', duration: 0.9, ease: 'expo.inOut' }, '-=0.1')
  })
}
