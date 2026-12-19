// UI sounds are synthesized with Web Audio (no files). Ambient music is added later.
let ctx: AudioContext | null = null
let on = false

function ac() {
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

export const sound = {
  get on() { return on },
  set(v: boolean) { on = v; if (v) ac() },
  tick() {
    if (!on) return
    const a = ac(), t = a.currentTime
    const o = a.createOscillator(), g = a.createGain()
    o.type = 'sine'; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.08)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.13)
  },
  shutter() {
    if (!on) return
    const a = ac(), t = a.currentTime
    for (const [dt, f] of [[0, 2400], [0.07, 1500]] as const) {
      const len = 0.05, buf = a.createBuffer(1, a.sampleRate * len, a.sampleRate), d = buf.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length)
      const s = a.createBufferSource(), flt = a.createBiquadFilter(), g = a.createGain()
      s.buffer = buf; flt.type = 'bandpass'; flt.frequency.value = f; g.gain.value = 0.22
      s.connect(flt).connect(g).connect(a.destination); s.start(t + dt)
    }
  },
  whoosh() {
    if (!on) return
    const a = ac(), t = a.currentTime, len = 0.5
    const buf = a.createBuffer(1, a.sampleRate * len, a.sampleRate), d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain()
    s.buffer = buf; f.type = 'bandpass'; f.Q.value = 0.8
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.25); f.frequency.exponentialRampToValueAtTime(400, t + len)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    s.connect(f).connect(g).connect(a.destination); s.start(t)
  },
}
