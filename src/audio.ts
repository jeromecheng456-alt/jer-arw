// All sound is made live with Web Audio — no music files.
//  • generative relaxing jazz, a different tune per page (keys, bass, brushes, vibes, vinyl crackle)
//  • a soft UI tick (event change, moving across the photo wall)
//  • the camera-shutter sample (opening a photo)
const BASE = import.meta.env.BASE_URL
const MUSIC_VOL = 0.55

type Q = 'maj9' | 'm9' | 'm11' | '13' | '7b9' | 'maj7#11'
type Feel = 'swing' | 'ballad' | 'bossa'
interface Style {
  name: string
  bpm: number
  /** key as a pitch class, 0 = C */
  key: number
  /** one chord per bar: [semitones above key, quality] */
  prog: [number, Q][]
  feel: Feel
  /** chance of a vibraphone note per eighth */
  vibes: number
}

// rootless voicings (3rds/7ths/extensions) — the "jazz" colour lives here
const VOICE: Record<Q, number[]> = {
  maj9: [4, 7, 11, 14],
  m9: [3, 7, 10, 14],
  m11: [3, 10, 14, 17],
  '13': [4, 10, 14, 21],
  '7b9': [4, 10, 13, 19],
  'maj7#11': [4, 11, 14, 18],
}
const TONES: Record<Q, number[]> = {
  maj9: [0, 4, 7, 11],
  m9: [0, 3, 7, 10],
  m11: [0, 3, 7, 10],
  '13': [0, 4, 7, 10],
  '7b9': [0, 4, 7, 10],
  'maj7#11': [0, 4, 7, 11],
}

export const STYLES: Record<string, Style> = {
  home: { name: 'Film Paper', bpm: 72, key: 5, feel: 'swing', vibes: 0.14, prog: [[0, 'maj9'], [9, 'm9'], [2, 'm9'], [7, '13']] },
  japan: { name: 'Kyoto Rain', bpm: 64, key: 1, feel: 'ballad', vibes: 0.2, prog: [[5, 'maj7#11'], [4, 'm9'], [2, 'm9'], [0, 'maj9']] },
  korea: {
    name: 'Han River Nights', bpm: 78, key: 3, feel: 'swing', vibes: 0.12,
    prog: [[2, 'm9'], [7, '13'], [0, 'maj9'], [0, 'maj9'], [4, 'm9'], [9, '7b9'], [2, 'm9'], [7, '13']],
  },
  phuket: { name: 'Bossa for Kata', bpm: 82, key: 7, feel: 'bossa', vibes: 0.12, prog: [[0, 'maj9'], [0, 'maj9'], [2, 'm9'], [7, '13']] },
  rinjani: { name: 'Summit Air', bpm: 60, key: 2, feel: 'ballad', vibes: 0.22, prog: [[0, 'm11'], [0, 'm11'], [10, 'maj9'], [10, 'maj9']] },
}

const COMP: Record<Feel, number[][]> = {
  swing: [[0], [3], [0, 5], [2, 7], [1, 4], [3, 6], [0, 3]],
  ballad: [[0], [0, 5], [0, 3, 6]],
  bossa: [[0, 3, 6], [2, 4, 7], [0, 3, 5]],
}

let ctx: AudioContext | null = null
let master: GainNode | null = null
let musicIn: GainNode | null = null
let musicOut: GainNode | null = null
let noise: AudioBuffer | null = null
let shutterBuf: AudioBuffer | null = null
let shutterAt = 0
let lastShutter = 0
let on = false
let want = 'home'
let style: Style = STYLES.home
let pending: Style | null = null
let timer = 0
let nextTime = 0
let step = 0
let bar = 0
let comp: number[] = [0]
let phrase = true
let melody = 74
let bassPrev = 41
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((f) => f())

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12)
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)]
const pc = (n: number) => ((n % 12) + 12) % 12

// ---------- graph ----------
function ensure(): AudioContext {
  if (!ctx) {
    const c = new AudioContext()
    ctx = c
    master = c.createGain()
    master.connect(c.destination)
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1

    musicIn = c.createGain()
    const warm = c.createBiquadFilter()
    warm.type = 'lowpass'
    warm.frequency.value = 5200
    warm.Q.value = 0.3
    const verb = c.createConvolver()
    verb.buffer = impulse(c, 2.8)
    const wet = c.createGain()
    wet.gain.value = 0.3
    const glue = c.createDynamicsCompressor()
    glue.threshold.value = -20
    glue.ratio.value = 3
    glue.attack.value = 0.01
    glue.release.value = 0.25
    musicOut = c.createGain()
    musicOut.gain.value = 0
    musicIn.connect(warm)
    warm.connect(glue)
    warm.connect(verb).connect(wet).connect(glue)
    glue.connect(musicOut).connect(master)

    // vinyl crackle bed under the music
    const vinyl = c.createBufferSource()
    vinyl.buffer = crackle(c, 7)
    vinyl.loop = true
    const vg = c.createGain()
    vg.gain.value = 0.35
    vinyl.connect(vg).connect(musicOut)
    vinyl.start()

    void loadShutter(c)
    if (import.meta.env.DEV) exposeMeter(c)
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function impulse(c: AudioContext, secs: number) {
  const len = Math.floor(c.sampleRate * secs)
  const b = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2)
  }
  return b
}

function crackle(c: AudioContext, secs: number) {
  const len = Math.floor(c.sampleRate * secs)
  const b = c.createBuffer(1, len, c.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.004
  for (let k = 0; k < secs * 14; k++) {
    const at = Math.floor(Math.random() * len)
    const amp = rand(0.05, 0.3) * (Math.random() < 0.5 ? -1 : 1)
    for (let j = 0; j < 30 && at + j < len; j++) d[at + j] += amp * Math.exp(-j / 4)
  }
  return b
}

async function loadShutter(c: AudioContext) {
  try {
    const res = await fetch(`${BASE}sfx/shutter.mp3`)
    const buf = await c.decodeAudioData(await res.arrayBuffer())
    const d = buf.getChannelData(0)
    let i = 0
    while (i < d.length && Math.abs(d[i]) < 0.02) i++ // skip leading silence
    shutterAt = Math.max(0, i / buf.sampleRate - 0.004)
    shutterBuf = buf
  } catch {
    /* no shutter sound; site still works */
  }
}

function exposeMeter(c: AudioContext) {
  const an = c.createAnalyser()
  an.fftSize = 2048
  master!.connect(an)
  const buf = new Float32Array(an.fftSize)
  ;(window as unknown as { __audioPeak: () => number }).__audioPeak = () => {
    an.getFloatTimeDomainData(buf)
    return buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  }
}

function out(pan: number): AudioNode {
  const p = ctx!.createStereoPanner()
  p.pan.value = Math.max(-1, Math.min(1, pan))
  p.connect(musicIn!)
  return p
}

// ---------- instruments ----------
/** Electric piano: 1:1 FM tine with a decaying bell attack. */
function keys(m: number, t: number, dur: number, vel: number) {
  const c = ctx!
  const f = mtof(m)
  const car = c.createOscillator()
  const mod = c.createOscillator()
  const mg = c.createGain()
  const g = c.createGain()
  car.frequency.value = f
  mod.frequency.value = f
  mg.gain.setValueAtTime(f * 1.3 * vel, t)
  mg.gain.exponentialRampToValueAtTime(f * 0.04 + 1, t + 0.9)
  mod.connect(mg).connect(car.frequency)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(0.11 * vel, t + 0.006)
  g.gain.setTargetAtTime(0.045 * vel, t + 0.006, 0.5)
  g.gain.setTargetAtTime(0.0001, t + dur, 0.18)
  car.connect(g).connect(out((m - 64) / 30))
  car.start(t)
  mod.start(t)
  car.stop(t + dur + 1.2)
  mod.stop(t + dur + 1.2)
}

/** Upright-ish bass: triangle + sine through a low-pass, plucked envelope. */
function bass(m: number, t: number, dur: number, vel: number) {
  const c = ctx!
  const f = mtof(m)
  const a = c.createOscillator()
  const b = c.createOscillator()
  const lp = c.createBiquadFilter()
  const g = c.createGain()
  a.type = 'triangle'
  a.frequency.value = f
  b.frequency.value = f
  lp.type = 'lowpass'
  lp.frequency.value = 650
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(0.36 * vel, t + 0.012)
  g.gain.setTargetAtTime(0.15 * vel, t + 0.012, 0.18)
  g.gain.setTargetAtTime(0.0001, t + dur * 0.95, 0.06)
  a.connect(lp)
  b.connect(lp)
  lp.connect(g).connect(out(0))
  a.start(t)
  b.start(t)
  a.stop(t + dur + 0.5)
  b.stop(t + dur + 0.5)
}

/** Vibraphone: sine + fast-fading overtone with a motor tremolo. */
function vibe(m: number, t: number, vel: number) {
  const c = ctx!
  const f = mtof(m)
  const o = c.createOscillator()
  const o2 = c.createOscillator()
  const g = c.createGain()
  const g2 = c.createGain()
  const trem = c.createGain()
  const lfo = c.createOscillator()
  const depth = c.createGain()
  o.frequency.value = f
  o2.frequency.value = f * 4
  lfo.frequency.value = 5.2
  depth.gain.value = 0.3
  lfo.connect(depth).connect(trem.gain)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(0.06 * vel, t + 0.004)
  g.gain.setTargetAtTime(0.0001, t + 0.004, 0.7)
  g2.gain.setValueAtTime(0.015 * vel, t)
  g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.25)
  o.connect(g)
  o2.connect(g2).connect(g)
  g.connect(trem).connect(out(rand(-0.4, 0.4)))
  for (const x of [o, o2, lfo]) {
    x.start(t)
    x.stop(t + 3)
  }
}

interface Hit { type: BiquadFilterType; freq: number; q?: number; attack: number; decay: number; gain: number; pan: number }
function hit(t: number, h: Hit) {
  const c = ctx!
  const s = c.createBufferSource()
  const f = c.createBiquadFilter()
  const g = c.createGain()
  s.buffer = noise
  f.type = h.type
  f.frequency.value = h.freq
  f.Q.value = h.q ?? 0.7
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(h.gain, t + h.attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + h.attack + h.decay)
  s.connect(f).connect(g).connect(out(h.pan))
  s.start(t, rand(0, 0.5), h.attack + h.decay + 0.05)
}
const ride = (t: number, v: number) => hit(t, { type: 'bandpass', freq: 7500, q: 0.9, attack: 0.002, decay: 0.45, gain: 0.05 * v, pan: 0.35 })
const hat = (t: number) => hit(t, { type: 'highpass', freq: 8000, attack: 0.001, decay: 0.045, gain: 0.03, pan: 0.25 })
const brush = (t: number, v: number) => hit(t, { type: 'bandpass', freq: 2600, q: 0.6, attack: 0.06, decay: 0.3, gain: 0.035 * v, pan: -0.2 })
const shaker = (t: number, v: number) => hit(t, { type: 'highpass', freq: 6500, attack: 0.004, decay: 0.05, gain: 0.022 * v, pan: 0.3 })
const rim = (t: number) => hit(t, { type: 'bandpass', freq: 1900, q: 4, attack: 0.001, decay: 0.05, gain: 0.09, pan: -0.25 })
function kick(t: number, v: number) {
  const c = ctx!
  const o = c.createOscillator()
  const g = c.createGain()
  o.frequency.setValueAtTime(90, t)
  o.frequency.exponentialRampToValueAtTime(45, t + 0.12)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(0.22 * v, t + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
  o.connect(g).connect(out(0))
  o.start(t)
  o.stop(t + 0.35)
}

// ---------- composition ----------
function voicing(root: number, q: Q) {
  const base = 48 + pc(root)
  let notes = VOICE[q].map((iv) => base + iv)
  while (notes[0] < 50) notes = notes.map((n) => n + 12)
  while (notes[notes.length - 1] > 77) notes = notes.map((n) => n - 12)
  return notes
}

function bassNote(p: number) {
  const opts = [36 + pc(p), 48 + pc(p)].filter((n) => n <= 55)
  const n = opts.reduce((a, b) => (Math.abs(b - bassPrev) < Math.abs(a - bassPrev) ? b : a))
  bassPrev = n
  return n
}

function nextMelody(root: number, q: Q) {
  const pool = new Set([...VOICE[q], 0, 2, 7].map((iv) => pc(root + iv)))
  const cands: number[] = []
  for (let n = 67; n <= 86; n++) if (pool.has(pc(n)) && Math.abs(n - melody) <= 5 && n !== melody) cands.push(n)
  melody = cands.length ? pick(cands) : 74
  return melody
}

function playStep(s: number, t: number) {
  const st = style
  const beat = 60 / st.bpm
  const [deg, q] = st.prog[bar % st.prog.length]
  const [nDeg] = st.prog[(bar + 1) % st.prog.length]
  const root = st.key + deg
  const nextRoot = st.key + nDeg
  const tones = TONES[q]

  if (s === 0) {
    comp = pick(COMP[st.feel])
    if (bar % 2 === 0) phrase = Math.random() < 0.6
  }

  if (st.feel === 'swing') {
    if (s % 2 === 0) {
      const b = s / 2
      const p = b === 0 ? root : b === 3 ? nextRoot + (Math.random() < 0.5 ? -1 : 1) : root + pick(tones.slice(1))
      bass(bassNote(p), t, beat * 0.9, b === 0 ? 1 : 0.8)
    }
    if ([0, 2, 3, 4, 6, 7].includes(s)) ride(t, s % 2 ? 0.55 : s === 2 || s === 6 ? 1 : 0.8)
    if (s === 2 || s === 6) hat(t)
    if (s === 0 && Math.random() < 0.5) kick(t, 0.5)
  } else if (st.feel === 'ballad') {
    if (s === 0) bass(bassNote(root), t, beat * 2, 0.9)
    if (s === 4) bass(bassNote(root + pick([7, tones[1]])), t, beat * (Math.random() < 0.3 ? 1 : 2), 0.75)
    if (s === 6 && Math.random() < 0.3) bass(bassNote(nextRoot - 1), t, beat, 0.6)
    if (s % 2 === 0) brush(t, s === 2 || s === 6 ? 1 : 0.7)
    if (s === 2 || s === 6) hat(t)
  } else {
    if (s === 0) bass(bassNote(root), t, beat * 1.5, 0.9)
    if (s === 3 || s === 4) bass(bassNote(root + 7), t, beat * (s === 3 ? 0.5 : 1.5), 0.75)
    if (s === 7) bass(bassNote(nextRoot), t, beat * 0.5, 0.7)
    shaker(t, s % 2 ? 0.6 : 1)
    if ((bar % 2 === 0 ? [0, 3, 6] : [2, 4]).includes(s)) rim(t)
    if (s === 0 || s === 4) kick(t, 0.35)
  }

  if (comp.includes(s)) {
    const dur = st.feel === 'ballad' ? beat * (s === 0 ? 3.5 : 1) : st.feel === 'bossa' ? beat * 0.7 : beat * rand(0.6, 1.4)
    const strum = st.feel === 'ballad' ? 0.025 : 0.008
    voicing(root, q).forEach((n, i) => keys(n, t + i * strum, dur, rand(0.55, 0.8)))
  }

  if (phrase && Math.random() < st.vibes * (s % 2 ? 1.3 : 0.8)) vibe(nextMelody(root, q), t, rand(0.5, 0.9))
}

function schedule() {
  const c = ctx!
  while (nextTime < c.currentTime + 0.15) {
    playStep(step, nextTime)
    const beat = 60 / style.bpm
    const swing = style.feel === 'bossa' ? 0.5 : 0.64
    nextTime += (step % 2 === 0 ? swing : 1 - swing) * beat
    step++
    if (step === 8) {
      step = 0
      bar++
      if (pending) {
        style = pending
        pending = null
        bar = 0
      }
    }
  }
}

function startMusic() {
  if (timer) return
  style = STYLES[want] ?? STYLES.home
  pending = null
  step = 0
  bar = 0
  nextTime = ctx!.currentTime + 0.1
  timer = window.setInterval(schedule, 25)
}

function stopMusic() {
  clearInterval(timer)
  timer = 0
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
  /** name of the tune for the current page */
  get trackName() {
    return (STYLES[want] ?? STYLES.home).name
  },
  onChange(f: () => void) {
    listeners.add(f)
  },
  /** Must be called from a user gesture (click) the first time. */
  enable(v: boolean) {
    on = v
    if (v) {
      const c = ensure()
      startMusic()
      musicOut!.gain.cancelScheduledValues(c.currentTime)
      musicOut!.gain.setTargetAtTime(MUSIC_VOL, c.currentTime, 1.2)
    } else if (ctx) {
      musicOut!.gain.cancelScheduledValues(ctx.currentTime)
      musicOut!.gain.setTargetAtTime(0, ctx.currentTime, 0.3)
      window.setTimeout(() => !on && stopMusic(), 1500)
    }
    notify()
  },
  /** Switch tune ('home' or an event slug); changes on the next bar line. */
  setTrack(key: string) {
    want = key
    const s = STYLES[key] ?? STYLES.home
    if (timer) pending = s === style ? null : s
    notify()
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
  tick(vol = 1) {
    if (!on || !ctx) return
    const t = ctx.currentTime
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sine'
    o.frequency.setValueAtTime(880, t)
    o.frequency.exponentialRampToValueAtTime(420, t + 0.08)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.05 * vol, t + 0.005)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
    o.connect(g).connect(master!)
    o.start(t)
    o.stop(t + 0.13)
  },
}
