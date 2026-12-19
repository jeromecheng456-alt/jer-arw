import gsap from 'gsap'

// DOM version of the RGB split: one shared SVG filter, applied only to the hovered image.
let rOff: SVGFEOffsetElement | null = null
let bOff: SVGFEOffsetElement | null = null
const state = { s: 0 }
let current: HTMLElement | null = null
let tween: gsap.core.Tween | null = null

function ensureFilter() {
  if (rOff) return
  const wrap = document.createElement('div')
  wrap.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
    <filter id="rgb-split" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
      <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r"/>
      <feOffset in="r" dx="0" dy="0" result="ro"/>
      <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g"/>
      <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b"/>
      <feOffset in="b" dx="0" dy="0" result="bo"/>
      <feBlend in="ro" in2="g" mode="screen" result="rg"/>
      <feBlend in="rg" in2="bo" mode="screen"/>
    </filter></svg>`
  document.body.append(wrap.firstElementChild!)
  const offs = document.querySelectorAll<SVGFEOffsetElement>('#rgb-split feOffset')
  rOff = offs[0]
  bOff = offs[1]
}

function apply() {
  rOff!.setAttribute('dx', state.s.toFixed(2))
  bOff!.setAttribute('dx', (-state.s).toFixed(2))
}

function pulse(el: HTMLElement, amount: number) {
  if (current && current !== el) current.style.filter = ''
  current = el
  el.style.filter = 'url(#rgb-split)'
  state.s = Math.max(state.s, amount)
  apply()
  tween?.kill()
  tween = gsap.to(state, {
    s: 0,
    duration: 0.9,
    ease: 'power3.out',
    onUpdate: apply,
    onComplete: () => {
      if (current) current.style.filter = ''
      current = null
    },
  })
}

/** Colour channels split as the cursor arrives/moves fast, then settle back to sharp. */
export function rgbHover(el: HTMLElement, reduced: boolean) {
  if (reduced) return
  ensureFilter()
  let lx = 0
  let ly = 0
  let lt = 0
  el.addEventListener('pointerenter', (e) => {
    lx = e.clientX
    ly = e.clientY
    lt = performance.now()
    pulse(el, e.pointerType === 'mouse' ? 7 : 5)
  })
  el.addEventListener('pointermove', (e) => {
    const now = performance.now()
    const v = Math.hypot(e.clientX - lx, e.clientY - ly) / Math.max(16, now - lt)
    lx = e.clientX
    ly = e.clientY
    lt = now
    if (v > 0.6) pulse(el, Math.min(9, v * 4))
  })
}
