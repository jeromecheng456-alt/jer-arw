import gsap from 'gsap'

/**
 * Preloader: counts up while assets load, then offers "enter with sound / in silence".
 * The choice click doubles as the user gesture browsers need before playing audio.
 */
export function runLoader(tasks: Promise<unknown>[], reduced: boolean, onEnter: (sound: boolean) => void): Promise<void> {
  const el = document.getElementById('loader')!
  const num = el.querySelector<HTMLElement>('.loader-num')!
  const fill = el.querySelector<HTMLElement>('.loader-fill')!
  const enter = el.querySelector<HTMLElement>('.loader-enter')!
  const state = { p: 0 }
  let done = 0
  const render = () => {
    num.textContent = String(Math.round(state.p * 100)).padStart(3, '0')
    fill.style.transform = `scaleX(${state.p})`
  }
  const bump = () => {
    done++
    gsap.to(state, { p: done / tasks.length, duration: 0.6, ease: 'power2.out', onUpdate: render })
  }
  tasks.forEach((t) => t.then(bump, bump))
  const minTime = new Promise((r) => setTimeout(r, reduced ? 200 : 1300))

  return Promise.all([Promise.allSettled(tasks), minTime]).then(
    () =>
      new Promise<void>((resolve) => {
        gsap.to(state, { p: 1, duration: 0.3, onUpdate: render })
        el.classList.add('ready')
        enter.hidden = false
        if (!reduced) gsap.from(enter.children, { opacity: 0, y: 12, stagger: 0.08, duration: 0.6, ease: 'power3.out' })
        enter.querySelector<HTMLButtonElement>('button')!.focus({ focusVisible: false } as FocusOptions)
        let went = false
        const go = (sound: boolean) => {
          if (went) return
          went = true
          onEnter(sound)
          const out = () => el.remove()
          if (reduced) {
            gsap.to(el, { opacity: 0, duration: 0.3, onComplete: out })
            resolve()
            return
          }
          gsap.to(el, { clipPath: 'inset(0% 0 100% 0)', duration: 1.1, ease: 'expo.inOut', onComplete: out })
          gsap.delayedCall(0.45, resolve)
        }
        enter.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
          b.addEventListener('click', () => go(b.dataset.sound === 'on')),
        )
      }),
  )
}
