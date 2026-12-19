import {
  DoubleSide, Group, Mesh, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, ShaderMaterial,
  Vector2, WebGLRenderer, type Texture,
} from 'three'
import gsap from 'gsap'

const vert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

// RGB split: grows when the cursor passes over a card or the ring spins, then settles to sharp.
const frag = /* glsl */ `
uniform sampler2D uTex; uniform float uSplit; uniform vec2 uDir; uniform float uDim;
varying vec2 vUv;
void main(){
  vec2 o = uDir * uSplit;
  float r = texture2D(uTex, vUv + o).r;
  float g = texture2D(uTex, vUv).g;
  float b = texture2D(uTex, vUv - o).b;
  vec3 col = mix(vec3(r, g, b), vec3(r, g, b) * 0.5, uDim);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`

export interface RingItem {
  aspect: number
  texture: Texture
}

export interface RingOptions {
  canvas: HTMLCanvasElement
  items: RingItem[]
  /** free: wheel/drag/keys step between cards (home). scroll: page scroll drives it (event page). */
  mode: 'free' | 'scroll'
  reduced: boolean
  onActive?: (i: number) => void
  onSelect?: (i: number, front: boolean) => void
  /** camera distance from the front card (bigger = smaller cards, more ring visible) */
  view?: number
}

const TAU = Math.PI * 2
const wrap = (a: number) => a - TAU * Math.round(a / TAU)
const H = 2.4
const VIEW = 7.4

export class Ring {
  dist = VIEW
  private view = VIEW
  private o: RingOptions
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(32, 1, 0.1, 200)
  private group = new Group()
  private meshes: Mesh[] = []
  private mats: ShaderMaterial[] = []
  private hover: number[] = []
  private pulse: number[] = []
  private angles: number[] = []
  private radius: number
  private rot = 0
  private lastRot = 0
  private vel = 0
  private goal = 0
  private tween: gsap.core.Tween | null = null
  private active = -1
  private hovered = -1
  private running = false
  private drag = { on: false, x: 0, y: 0, moved: 0, touch: false, from: 0 }
  private wheelAcc = 0
  private wheelLock = 0
  private wheelTimer = 0
  private pointer = new Vector2(9, 9)
  private pointerSpeed = 0
  private tilt = new Vector2()
  private ray = new Raycaster()
  private mul = 1

  constructor(o: RingOptions) {
    this.o = o
    this.view = this.dist = o.view ?? VIEW
    // space cards by their real widths so mixed portrait/landscape sit evenly on the ring
    const widths = o.items.map((it) => H * it.aspect)
    const sum = widths.reduce((a, b) => a + b, 0)
    this.radius = Math.max(2.8, (sum + 0.55 * widths.length) / TAU)
    const gap = (TAU * this.radius - sum) / widths.length
    let arc = 0
    widths.forEach((w, i) => {
      if (i > 0) arc += widths[i - 1] / 2 + gap + w / 2
      this.angles.push(arc / this.radius)
    })

    this.renderer = new WebGLRenderer({ canvas: o.canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.scene.add(this.group)
    o.items.forEach((it, i) => this.addCard(it.texture, widths[i], this.angles[i]))

    o.canvas.style.touchAction = o.mode === 'free' ? 'none' : 'pan-y'
    addEventListener('resize', this.resize)
    o.canvas.addEventListener('pointerdown', this.onDown)
    o.canvas.addEventListener('pointerleave', this.onLeave)
    addEventListener('pointermove', this.onMove)
    addEventListener('pointerup', this.onUp)
    addEventListener('pointercancel', this.onCancel)
    if (o.mode === 'free') {
      addEventListener('wheel', this.onWheel, { passive: true })
      addEventListener('keydown', this.onKey)
    }
    this.sync()
    this.resume()
  }

  get index() {
    return this.active
  }

  private addCard(tex: Texture, w: number, angle: number) {
    const R = this.radius
    const geo = new PlaneGeometry(w, H, 32, 1)
    const pos = geo.attributes.position
    // bend the plane onto the ring's curve (done on the CPU so raycasting stays exact)
    for (let i = 0; i < pos.count; i++) {
      const a = pos.getX(i) / R
      pos.setX(i, Math.sin(a) * R)
      pos.setZ(i, (Math.cos(a) - 1) * R)
    }
    pos.needsUpdate = true
    geo.computeBoundingSphere()
    const mat = new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      side: DoubleSide,
      uniforms: { uTex: { value: tex }, uSplit: { value: 0 }, uDir: { value: new Vector2(1, 0) }, uDim: { value: 0 } },
    })
    const mesh = new Mesh(geo, mat)
    mesh.position.z = R
    const holder = new Group()
    holder.rotation.y = angle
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
    this.mul = w < 700 ? 1.5 : 1
    this.camera.updateProjectionMatrix()
  }

  private nearest() {
    let best = 0
    let bd = Infinity
    this.angles.forEach((a, i) => {
      const d = Math.abs(wrap(a + this.rot))
      if (d < bd) {
        bd = d
        best = i
      }
    })
    return best
  }

  /** Free mode: rotate the shortest way so card i faces the viewer. */
  goTo(i: number, instant = false) {
    if (this.o.mode !== 'free') return
    const target = this.rot - wrap(this.angles[i] + this.rot)
    this.vel = 0
    this.tween?.kill()
    this.tween = null
    if (instant || this.o.reduced) {
      this.rot = target
      this.sync()
      return
    }
    const s = { r: this.rot }
    this.tween = gsap.to(s, {
      r: target,
      duration: 1.1,
      ease: 'power3.inOut',
      onUpdate: () => {
        this.rot = s.r
      },
      onComplete: () => {
        this.tween = null
      },
    })
  }

  /** +1 = the card on the right comes to the front. */
  next(dir: 1 | -1) {
    const n = this.angles.length
    this.goTo((this.active + dir + n) % n)
  }

  /** Scroll mode: 0 = first card in front, 1 = last card in front. */
  setProgress(p: number) {
    const n = this.angles.length
    const f = Math.max(0, Math.min(1, p)) * (n - 1)
    const i0 = Math.floor(f)
    const i1 = Math.min(n - 1, i0 + 1)
    this.goal = -(this.angles[i0] + (this.angles[i1] - this.angles[i0]) * (f - i0))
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
      this.next(this.wheelAcc > 0 ? 1 : -1) // scroll down → card on the right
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
    this.drag = { on: true, x: e.clientX, y: e.clientY, moved: 0, touch: e.pointerType !== 'mouse', from: this.active }
    this.setPointer(e)
    if (this.o.mode === 'free') {
      this.tween?.kill()
      this.tween = null
      this.vel = 0
    }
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
    if (this.o.mode !== 'free') return
    // drag left / swipe up → card on the right comes forward
    const d = this.drag.touch && Math.abs(dy) > Math.abs(dx) ? dy : dx
    this.rot += d * 0.0045
    this.vel = d * 0.0045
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
    if (this.o.mode !== 'free') return
    const n = this.nearest()
    if (n === this.drag.from && Math.abs(this.vel) > 0.012) this.next(this.vel < 0 ? 1 : -1)
    else this.goTo(n)
  }

  private onLeave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') this.pointer.set(9, 9)
  }

  private onKey = (e: KeyboardEvent) => {
    if (!this.running || document.querySelector('dialog[open]')) return
    const t = e.target as HTMLElement
    if (t.closest('input, textarea, select')) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault()
      this.next(1)
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault()
      this.next(-1)
    } else if (e.key === 'Enter' && (t === document.body || t === this.o.canvas)) {
      this.o.onSelect?.(this.active, true)
    }
  }

  private pick(): number {
    if (this.pointer.x > 1.5) return -1
    this.ray.setFromCamera(this.pointer, this.camera)
    const hit = this.ray.intersectObjects(this.meshes, false)[0]
    return hit ? this.meshes.indexOf(hit.object as Mesh) : -1
  }

  private click() {
    const i = this.pick()
    if (i < 0) return
    const front = i === this.active
    if (this.o.mode === 'free' && !front) this.goTo(i)
    this.o.onSelect?.(i, front)
  }

  private sync() {
    const k = this.nearest()
    if (k !== this.active) {
      this.active = k
      this.o.onActive?.(k)
    }
  }

  private tick = () => {
    if (this.o.mode === 'free') {
      if (!this.tween && !this.drag.on) {
        this.rot += this.vel
        this.vel *= 0.88
      }
    } else {
      this.rot += (this.goal - this.rot) * (this.o.reduced ? 1 : 0.1)
    }
    const speed = Math.abs(this.rot - this.lastRot)
    this.lastRot = this.rot
    this.group.rotation.y = this.rot
    this.sync()

    const k = 2.8 / this.radius
    const px = this.pointer.x > 1.5 ? 0 : this.pointer.x
    const py = this.pointer.x > 1.5 ? 0 : this.pointer.y
    if (!this.o.reduced) {
      this.tilt.x += (py * 0.06 * k - this.tilt.x) * 0.06
      this.tilt.y += (px * 0.08 * k - this.tilt.y) * 0.06
      this.scene.rotation.x = 0.04 - this.tilt.x
      this.scene.rotation.y = this.tilt.y
    }
    this.camera.position.set(0, 0.2, this.radius + this.dist * this.mul)
    this.camera.lookAt(0, 0, this.radius * 0.5)

    const prev = this.hovered
    this.hovered = this.drag.on && this.drag.moved > 8 ? -1 : this.pick()
    if (this.hovered !== prev && this.hovered >= 0) this.pulse[this.hovered] = 1
    this.o.canvas.style.cursor = this.hovered >= 0 ? 'pointer' : this.o.mode === 'free' ? 'grab' : ''

    const spin = Math.min(speed * 0.35, 0.03)
    const move = Math.min(this.pointerSpeed * 0.12, 0.014)
    this.pointerSpeed *= 0.85
    this.mats.forEach((m, i) => {
      this.hover[i] += ((i === this.hovered ? 1 : 0) - this.hover[i]) * 0.15
      this.pulse[i] *= 0.92
      const u = m.uniforms
      u.uSplit.value = this.o.reduced ? 0 : this.pulse[i] * 0.014 + this.hover[i] * move + spin
      u.uDir.value.set(px || 1, py * 0.4).normalize()
      u.uDim.value = Math.max(0, Math.min(1, (0.25 - Math.cos(this.angles[i] + this.rot)) * 0.9))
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
