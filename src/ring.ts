import {
  DoubleSide, Group, Mesh, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, ShaderMaterial,
  Vector2, WebGLRenderer, type Texture,
} from 'three'
import gsap from 'gsap'

const vert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

// RGB split (cursor passes over a card / the wheel spins); cards away from the front turn grey,
// and the ones round the back fade out so they don't show through as a dark strip.
// The -0.7 mip bias keeps the shrunk photo crisp instead of picking a blurrier mipmap.
const frag = /* glsl */ `
uniform sampler2D uTex; uniform float uSplit; uniform vec2 uDir; uniform float uDim; uniform float uGrey; uniform float uFade;
varying vec2 vUv;
void main(){
  vec2 o = uDir * uSplit;
  float r = texture2D(uTex, vUv + o, -0.7).r;
  float g = texture2D(uTex, vUv, -0.7).g;
  float b = texture2D(uTex, vUv - o, -0.7).b;
  vec3 col = vec3(r, g, b);
  col = mix(col, vec3(dot(col, vec3(0.299, 0.587, 0.114))), uGrey);
  col = mix(col, col * 0.5, uDim);
  gl_FragColor = vec4(col, 1.0 - uFade);
  #include <colorspace_fragment>
}`

export interface RingItem {
  aspect: number
  texture: Texture
}

export interface RingOptions {
  canvas: HTMLCanvasElement
  items: RingItem[]
  reduced: boolean
  /** item index (not slot) of the card now in front; dir 1 = it came up from below */
  onActive?: (i: number, dir: 1 | -1) => void
  onSelect?: (i: number, front: boolean) => void
  /** camera distance from the front card (bigger = smaller cards) */
  view?: number
}

const TAU = Math.PI * 2
const wrap = (a: number) => a - TAU * Math.round(a / TAU)
const H = 2.4 // card height (world units); width follows the photo's aspect
const GAP = 0.42 // space between stacked cards
const MIN_SLOTS = 10 // events repeat round the wheel so it always looks full (a single event stays one still card)
const VIEW = 9.5
const FOV = 32

/**
 * Home wheel (after eugenetkv.com): event covers stacked on a vertical wheel that turns about the
 * horizontal axis. Scroll down / drag up / ↓ brings the card below up to the front.
 */
export class Ring {
  dist = VIEW
  private view = VIEW
  private o: RingOptions
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(FOV, 1, 0.1, 200)
  private group = new Group()
  private meshes: Mesh[] = []
  private mats: ShaderMaterial[] = []
  private hover: number[] = []
  private pulse: number[] = []
  /** slot → item index */
  private slots: number[] = []
  private angles: number[] = []
  private radius: number
  private rot = 0
  private lastRot = 0
  private vel = 0
  private tween: gsap.core.Tween | null = null
  private active = -1
  private hovered = -1
  private running = false
  private drag = { on: false, x: 0, y: 0, moved: 0, from: 0 }
  private wheelAcc = 0
  private wheelLock = 0
  private wheelTimer = 0
  private pointer = new Vector2(9, 9)
  private pointerSpeed = 0
  private tilt = new Vector2()
  private ray = new Raycaster()
  private mul = 1
  private ppu = 100 // CSS px per world unit at the front card

  constructor(o: RingOptions) {
    this.o = o
    this.view = this.dist = o.view ?? VIEW
    const n = o.items.length
    const reps = n === 1 ? 1 : Math.ceil(MIN_SLOTS / n)
    for (let r = 0; r < reps; r++) for (let i = 0; i < n; i++) this.slots.push(i)
    const S = this.slots.length
    this.radius = Math.max(2.8, (Math.max(S, MIN_SLOTS) * (H + GAP)) / TAU)
    this.slots.forEach((_, s) => this.angles.push((s / S) * TAU))

    this.renderer = new WebGLRenderer({ canvas: o.canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.scene.add(this.group)
    this.slots.forEach((it, s) => this.addCard(o.items[it].texture, H * o.items[it].aspect, this.angles[s]))

    o.canvas.style.touchAction = 'none'
    addEventListener('resize', this.resize)
    o.canvas.addEventListener('pointerdown', this.onDown)
    o.canvas.addEventListener('pointerleave', this.onLeave)
    addEventListener('pointermove', this.onMove)
    addEventListener('pointerup', this.onUp)
    addEventListener('pointercancel', this.onCancel)
    addEventListener('wheel', this.onWheel, { passive: true })
    addEventListener('keydown', this.onKey)
    this.sync()
    this.resume()
  }

  /** item index of the front card */
  get index() {
    return this.slots[this.active]
  }

  private addCard(tex: Texture, w: number, angle: number) {
    const R = this.radius
    const geo = new PlaneGeometry(w, H, 1, 24)
    const pos = geo.attributes.position
    // bend the plane onto the wheel's curve (CPU side so raycasting stays exact)
    for (let i = 0; i < pos.count; i++) {
      const a = pos.getY(i) / R
      pos.setY(i, Math.sin(a) * R)
      pos.setZ(i, (Math.cos(a) - 1) * R)
    }
    pos.needsUpdate = true
    geo.computeBoundingSphere()
    const mat = new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      side: DoubleSide,
      transparent: true,
      uniforms: {
        uTex: { value: tex }, uSplit: { value: 0 }, uDir: { value: new Vector2(0, 1) },
        uDim: { value: 0 }, uGrey: { value: 0 }, uFade: { value: 0 },
      },
    })
    const mesh = new Mesh(geo, mat)
    mesh.position.z = R
    const holder = new Group()
    holder.rotation.x = angle // positive = below the front card
    holder.add(mesh)
    this.group.add(holder)
    this.meshes.push(mesh)
    this.mats.push(mat)
    this.hover.push(0)
    this.pulse.push(0)
  }

  private resize = () => {
    const c = this.o.canvas
    const w = c.clientWidth || innerWidth
    const h = c.clientHeight || innerHeight
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.mul = w < 700 ? 1.45 : 1
    this.camera.updateProjectionMatrix()
    this.ppu = h / (2 * this.view * this.mul * Math.tan((FOV * Math.PI) / 360))
  }

  /** On-screen size (CSS px) of item i's card when it is at the front and the camera is at rest. */
  frontSize(i: number) {
    return { w: H * this.o.items[i].aspect * this.ppu, h: H * this.ppu }
  }

  /**
   * How far (CSS px, +x right, +y down) the pointer tilt has moved the front card off centre,
   * so page text can drift with it. Scene rotation is Euler XYZ: rotation.y = tilt.y, rotation.x = -tilt.x.
   */
  drift() {
    const k = this.radius * this.ppu
    return { x: Math.sin(this.tilt.y) * k, y: -Math.cos(this.tilt.y) * Math.sin(this.tilt.x) * k }
  }

  private nearest() {
    let best = 0
    let bd = Infinity
    this.angles.forEach((a, s) => {
      const d = Math.abs(wrap(a + this.rot))
      if (d < bd) {
        bd = d
        best = s
      }
    })
    return best
  }

  private goToSlot(s: number, instant = false) {
    const target = this.rot - wrap(this.angles[s] + this.rot)
    this.vel = 0
    this.tween?.kill()
    this.tween = null
    if (instant || this.o.reduced) {
      this.rot = target
      this.sync()
      return
    }
    const st = { r: this.rot }
    this.tween = gsap.to(st, {
      r: target,
      duration: 1.1,
      ease: 'power3.inOut',
      onUpdate: () => {
        this.rot = st.r
      },
      onComplete: () => {
        this.tween = null
      },
    })
  }

  /** Turn the shortest way so a card showing item i faces the viewer. */
  goTo(i: number, instant = false) {
    let best = this.active
    let bd = Infinity
    this.slots.forEach((it, s) => {
      if (it !== i) return
      const d = Math.abs(wrap(this.angles[s] + this.rot))
      if (d < bd) {
        bd = d
        best = s
      }
    })
    this.goToSlot(best, instant)
  }

  /** +1 = the card below comes up to the front. */
  next(dir: 1 | -1) {
    const S = this.slots.length
    this.goToSlot((this.active + dir + S) % S)
  }

  private onWheel = (e: WheelEvent) => {
    if (!this.running || document.querySelector('dialog[open]')) return
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
    const now = performance.now()
    clearTimeout(this.wheelTimer)
    this.wheelTimer = window.setTimeout(() => (this.wheelAcc = 0), 180)
    if (now < this.wheelLock) {
      // swallow a trackpad's momentum tail so one flick = one card
      if (Math.abs(d) < 14) this.wheelLock = now + 160
      return
    }
    this.wheelAcc += d
    if (Math.abs(this.wheelAcc) > 40) {
      this.next(this.wheelAcc > 0 ? 1 : -1) // scroll down → card below
      this.wheelAcc = 0
      this.wheelLock = now + 620
    }
  }

  private setPointer(e: PointerEvent) {
    const r = this.o.canvas.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * 2 - 1
    const y = -((e.clientY - r.top) / r.height) * 2 + 1
    if (this.pointer.x < 2) this.pointerSpeed = Math.min(1, this.pointerSpeed + Math.hypot(x - this.pointer.x, y - this.pointer.y))
    this.pointer.set(x, y)
  }

  private onDown = (e: PointerEvent) => {
    if (!this.running) return
    this.drag = { on: true, x: e.clientX, y: e.clientY, moved: 0, from: this.active }
    this.setPointer(e)
    this.tween?.kill()
    this.tween = null
    this.vel = 0
  }

  private onMove = (e: PointerEvent) => {
    if (!this.running) return
    if (e.pointerType === 'mouse' || this.drag.on) this.setPointer(e)
    if (!this.drag.on) return
    const dx = e.clientX - this.drag.x
    const dy = e.clientY - this.drag.y
    this.drag.x = e.clientX
    this.drag.y = e.clientY
    this.drag.moved += Math.abs(dx) + Math.abs(dy)
    // drag up (or left) → card below comes forward; the wheel follows the pointer 1:1
    const d = Math.abs(dy) >= Math.abs(dx) ? dy : dx
    if (this.slots.length === 1) return // nothing to turn to
    const k = 1 / (this.radius * this.ppu)
    this.rot += d * k
    this.vel = d * k
  }

  private onUp = (e: PointerEvent) => {
    if (!this.drag.on) return
    this.drag.on = false
    if (e.target === this.o.canvas && this.drag.moved < 8) {
      this.click()
      return
    }
    this.release()
  }

  private onCancel = () => {
    if (!this.drag.on) return
    this.drag.on = false
    this.release()
  }

  private release() {
    const n = this.nearest()
    if (n === this.drag.from && Math.abs(this.vel) > 0.003) this.next(this.vel < 0 ? 1 : -1)
    else this.goToSlot(n)
  }

  private onLeave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') this.pointer.set(9, 9)
  }

  private onKey = (e: KeyboardEvent) => {
    if (!this.running || document.querySelector('dialog[open]')) return
    const t = e.target as HTMLElement
    if (t.closest('input, textarea, select')) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault()
      this.next(1)
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault()
      this.next(-1)
    } else if (e.key === 'Enter' && (t === document.body || t === this.o.canvas)) {
      this.o.onSelect?.(this.index, true)
    }
  }

  private pick(): number {
    if (this.pointer.x > 1.5) return -1
    this.ray.setFromCamera(this.pointer, this.camera)
    const hit = this.ray.intersectObjects(this.meshes, false)[0]
    return hit ? this.meshes.indexOf(hit.object as Mesh) : -1
  }

  private click() {
    const s = this.pick()
    if (s < 0) return
    const front = s === this.active
    if (!front) this.goToSlot(s)
    this.o.onSelect?.(this.slots[s], front)
  }

  private sync() {
    const k = this.nearest()
    if (k === this.active) return
    const S = this.slots.length
    const dir: 1 | -1 = this.active < 0 || (k - this.active + S) % S <= S / 2 ? 1 : -1
    this.active = k
    this.o.onActive?.(this.slots[k], dir)
  }

  private tick = () => {
    if (!this.tween && !this.drag.on) {
      this.rot += this.vel
      this.vel *= 0.88
    }
    const speed = Math.abs(this.rot - this.lastRot)
    this.lastRot = this.rot
    this.group.rotation.x = this.rot
    this.sync()

    const px = this.pointer.x > 1.5 ? 0 : this.pointer.x
    const py = this.pointer.x > 1.5 ? 0 : this.pointer.y
    if (!this.o.reduced) {
      this.tilt.x += (py * 0.05 - this.tilt.x) * 0.06
      this.tilt.y += (px * 0.09 - this.tilt.y) * 0.06
      this.scene.rotation.x = -this.tilt.x
      this.scene.rotation.y = this.tilt.y
    }
    this.camera.position.set(0, 0, this.radius + this.dist * this.mul)
    this.camera.lookAt(0, 0, 0)

    const prev = this.hovered
    this.hovered = this.drag.on && this.drag.moved > 8 ? -1 : this.pick()
    if (this.hovered !== prev && this.hovered >= 0) this.pulse[this.hovered] = 1
    this.o.canvas.style.cursor = this.hovered >= 0 ? 'pointer' : this.slots.length === 1 ? 'default' : 'grab'

    const spin = Math.min(speed * 0.5, 0.03)
    const move = Math.min(this.pointerSpeed * 0.12, 0.014)
    this.pointerSpeed *= 0.85
    this.mats.forEach((m, s) => {
      this.hover[s] += ((s === this.hovered ? 1 : 0) - this.hover[s]) * 0.15
      this.pulse[s] *= 0.92
      const off = Math.abs(wrap(this.angles[s] + this.rot))
      const u = m.uniforms
      u.uSplit.value = this.o.reduced ? 0 : this.pulse[s] * 0.014 + this.hover[s] * move + spin
      u.uDir.value.set(px * 0.6, 1).normalize() // mostly vertical, the way the wheel turns
      u.uGrey.value = Math.min(1, Math.max(0, (off - 0.06) / 0.3))
      u.uDim.value = Math.max(0, Math.min(1, (0.35 - Math.cos(off)) * 0.9))
      u.uFade.value = Math.max(0, Math.min(0.9, (off - 0.9) / 1.1))
    })
    this.renderer.render(this.scene, this.camera)
  }

  /** Camera pushes into the front card (page-leave transition). */
  dive(): Promise<void> {
    return new Promise((res) => {
      if (this.o.reduced) return res()
      gsap.to(this, { dist: 1.7, duration: 1, ease: 'power3.in', onComplete: () => res() })
    })
  }

  /** Camera arrives from far away (page-enter). */
  intro() {
    if (this.o.reduced) {
      this.dist = this.view
      return
    }
    gsap.fromTo(this, { dist: this.view + 11 }, { dist: this.view, duration: 1.8, ease: 'expo.out' })
  }

  resetView() {
    gsap.killTweensOf(this)
    this.dist = this.view
  }

  pause() {
    if (!this.running) return
    this.running = false
    this.drag.on = false
    gsap.ticker.remove(this.tick)
  }

  resume() {
    if (this.running) return
    this.running = true
    this.resize()
    gsap.ticker.add(this.tick)
  }

  dispose() {
    this.pause()
    this.tween?.kill()
    gsap.killTweensOf(this)
    removeEventListener('resize', this.resize)
    removeEventListener('pointermove', this.onMove)
    removeEventListener('pointerup', this.onUp)
    removeEventListener('pointercancel', this.onCancel)
    removeEventListener('wheel', this.onWheel)
    removeEventListener('keydown', this.onKey)
    this.meshes.forEach((m) => m.geometry.dispose())
    this.mats.forEach((m) => m.dispose())
    this.o.items.forEach((it) => it.texture.dispose())
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
