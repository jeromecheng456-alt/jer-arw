// Sound: shutter sample (public/sfx), synthesized UI tick, crossfading ambient music.
const BASE = import.meta.env.BASE_URL
const MUSIC_VOL = 0.32

let ctx: AudioContext | null = null
let master: GainNode | null = null
let shutterBuf: AudioBuffer | null = null
let shutterAt = 0
let lastShutter = 0
let on = false
let want = 'home'
let playing: string | null = null
const tracks = new Map<string, { el: HTMLAudioElement; gain: GainNode }>()
const listeners = new Set<() => void>()

function ensure(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.connect(ctx.destination)
    void loadShutter(ctx)
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

async function loadShutter(c: AudioContext) {
  try {
    const res = await fetch(`${BASE}sfx/shutter.mp3`)
    const buf = await c.decodeAudioData(await res.arrayBuffer())
    // skip leading silence so the click lands on the scroll, not after it
    const d = buf.getChannelData(0)
    let i = 0
    while (i < d.length && Math.abs(d[i]) < 0.02) i++
    shutterAt = Math.max(0, i / buf.sampleRate - 0.004)
    shutterBuf = buf
  } catch {
    /* no shutter sound; site still works */
  }
}

function track(key: string) {
  let t = tracks.get(key)
  if (!t) {
    const c = ensure()
    const el = new Audio(`${BASE}audio/${key}.mp3`)
    el.loop = true
    el.preload = 'auto'
    const gain = c.createGain()
    gain.gain.value = 0
    c.createMediaElementSource(el).connect(gain).connect(master!)
    t = { el, gain }
    tracks.set(key, t)
  }
  return t
}

function fadeTo(key: string | null) {
  const c = ensure()
  const now = c.currentTime
  playing = key
  for (const [k, t] of tracks) {
    if (k === key) continue
    t.gain.gain.cancelScheduledValues(now)
    t.gain.gain.setTargetAtTime(0, now, 0.5)
    window.setTimeout(() => {
      if (playing !== k) t.el.pause()
    }, 3000)
  }
  if (key) {
    const t = track(key)
    void t.el.play().catch(() => {})
    t.gain.gain.cancelScheduledValues(now)
    t.gain.gain.setTargetAtTime(MUSIC_VOL, now, 0.9)
  }
  listeners.forEach((f) => f())
}

document.addEventListener('visibilitychange', () => {
  if (!ctx) return
  if (document.hidden) void ctx.suspend()
  else if (on) void ctx.resume()
})

export const audio = {
  get on() {
    return on
  },
  get track() {
    return want
  },
  onChange(f: () => void) {
    listeners.add(f)
  },
  /** Must be called from a user gesture (click) the first time. */
  enable(v: boolean) {
    on = v
    if (v) ensure()
    if (ctx) fadeTo(v ? want : null)
    listeners.forEach((f) => f())
  },
  setTrack(key: string) {
    want = key
    if (on && ctx) fadeTo(key)
    listeners.forEach((f) => f())
  },
  shutter(vol = 0.9) {
    if (!on || !ctx || !shutterBuf) return
    const t = performance.now()
    if (t - lastShutter < 80) return
    lastShutter = t
    const s = ctx.createBufferSource()
    const g = ctx.createGain()
    s.buffer = shutterBuf
    g.gain.value = vol
    s.connect(g).connect(master!)
    s.start(0, shutterAt)
  },
  tick() {
    if (!on || !ctx) return
    const t = ctx.currentTime
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sine'
    o.frequency.setValueAtTime(880, t)
    o.frequency.exponentialRampToValueAtTime(420, t + 0.08)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.005)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
    o.connect(g).connect(master!)
    o.start(t)
    o.stop(t + 0.13)
  },
}
