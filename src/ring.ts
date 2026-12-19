import {
  Group, Mesh, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, ShaderMaterial,
  Vector2, WebGLRenderer, type Texture,
} from 'three'
import gsap from 'gsap'
import type { EventData } from './data'

const vert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`

// RGB split: strength rises on hover and with spin speed, direction follows the cursor.
const frag = /* glsl */ `
uniform sampler2D uTex; uniform float uSplit; uniform vec2 uDir; uniform float uDim;
varying vec2 vUv;
void main(){
  vec2 o = uDir * uSplit;
  float r = texture2D(uTex, vUv + o).r;
  float g = texture2D(uTex, vUv).g;
  float b = texture2D(uTex, vUv - o).b;
  vec3 col = vec3(r,g,b);
  col = mix(col, col * 0.55, uDim);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`

interface Card { mesh: Mesh; mat: ShaderMaterial; hover: number; index: number }

export interface RingOptions {
  canvas: HTMLCanvasElement
  events: EventData[]
  textures: Texture[]
  onActive(i: number): void
  onSelect(i: number): void
  onTick(): void
  reduced: boolean
}

export class Ring {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(32, 1, 0.1, 100)
  private group = new Group()
  private cards: Card[] = []
  private ray = new Raycaster()
  private pointer = new Vector2(9, 9)
  private step: number
  private radius: number
  private rot = 0
  private vel = 0
  private target: number | null = null
  private active = -1
  private hovered = -1
  private idle: gsap.core.Tween | null = null
  private drag = { on: false, x: 0, moved: 0 }
  private tilt = new Vector2()

  private o: RingOptions
  constructor(o: RingOptions) {
    this.o = o
    const n = o.events.length
    this.step = (Math.PI * 2) / n
    const H = 2.4
    const maxW = Math.max(...o.events.map((e) => H * e.aspect))
    this.radius = Math.max(2.8, (n * maxW * 1.12) / (Math.PI * 2))
    this.renderer = new WebGLRenderer({ canvas: o.canvas, alpha: true, antialias: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.scene.add(this.group)
    o.events.forEach((e, i) => this.addCard(e, o.textures[i], i, H))
    this.camera.position.set(0, 0.2, this.radius + 7.4)
    this.camera.lookAt(0, 0, this.radius * 0.5)
    this.resize()
    addEventListener('resize', this.resize)
    const el = o.canvas
    el.addEventListener('wheel', this.onWheel, { passive: true })
    el.addEventListener('pointerdown', this.onDown)
    addEventListener('pointermove', this.onMove)
    addEventListener('pointerup', this.onUp)
    el.addEventListener('pointerleave', () => this.pointer.set(9, 9))
    addEventListener('keydown', this.onKey)
    gsap.ticker.add(this.tick)
    this.snapTo(0, true)
  }

  private addCard(e: EventData, tex: Texture, index: number, H: number) {
    const w = H * e.aspect
    const geo = new PlaneGeometry(w, H, 32, 1)
    const pos = geo.attributes.position
    const R = this.radius
    // bend the plane onto the ring so it follows the curve (also keeps raycast accurate)
    for (let i = 0; i < pos.count; i++) {
      const a = pos.getX(i) / R
      pos.setX(i, Math.sin(a) * R)
      pos.setZ(i, (Math.cos(a) - 1) * R)
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
    const mat = new ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: false, side: 2,
      uniforms: { uTex: { value: tex }, uSplit: { value: 0 }, uDir: { value: new Vector2(1, 0) }, uDim: { value: 0 } },
    })
    const mesh = new Mesh(geo, mat)
    mesh.position.z = R
    const holder = new Group()
    holder.rotation.y = index * this.step
    holder.add(mesh)
    this.group.add(holder)
    this.cards.push({ mesh, mat, hover: 0, index })
  }

  private resize = () => {
    const c = this.o.canvas
    const w = c.clientWidth, h = c.clientHeight
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // narrow screens: pull camera back so the front card always fits
    this.camera.position.z = this.radius + (w < 700 ? 11 : 7.4)
    this.camera.updateProjectionMatrix()
  }

  private snapTo(i: number, instant = false) {
    const n = this.cards.length
    const cur = Math.round(-this.rot / this.step)
    // shortest path
    let d = ((i - (((cur % n) + n) % n)) % n + n) % n
    if (d > n / 2) d -= n
    this.target = -(cur + d) * this.step
    this.vel = 0
    this.idle?.kill()
    if (instant || this.o.reduced) { this.rot = this.target; this.target = null; this.sync(); return }
    const state = { r: this.rot }
    this.idle = gsap.to(state, {
      r: this.target, duration: 1.1, ease: 'power3.inOut',
      onUpdate: () => { this.rot = state.r },
      onComplete: () => { this.target = null },
    })
    this.o.onTick()
  }

  goTo(i: number) { this.snapTo(i) }

  private settle() {
    const k = Math.round(-this.rot / this.step)
    this.snapTo((((k % this.cards.length) + this.cards.length) % this.cards.length))
  }

  private settleTimer = 0
  private kick(dv: number) {
    this.idle?.kill(); this.target = null
    this.vel += dv
    clearTimeout(this.settleTimer)
    this.settleTimer = window.setTimeout(() => { if (!this.drag.on) this.settle() }, 160)
  }

  private onWheel = (e: WheelEvent) => this.kick((e.deltaY + e.deltaX) * 0.00018)
  private onDown = (e: PointerEvent) => { this.drag = { on: true, x: e.clientX, moved: 0 }; this.idle?.kill(); this.target = null; this.o.canvas.setPointerCapture(e.pointerId) }
  private onMove = (e: PointerEvent) => {
    const r = this.o.canvas.getBoundingClientRect()
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    if (this.drag.on) {
      const dx = e.clientX - this.drag.x
      this.drag.x = e.clientX
      this.drag.moved += Math.abs(dx)
      this.rot += dx * 0.0042
      this.vel = dx * 0.0042
    }
  }
  private onUp = (e: PointerEvent) => {
    if (!this.drag.on) return
    const wasClick = this.drag.moved < 6
    this.drag.on = false
    if (wasClick) this.click(e)
    else this.kick(0)
  }
  private onKey = (e: KeyboardEvent) => {
    const n = this.cards.length
    if (e.key === 'ArrowRight') this.snapTo((this.active + 1) % n)
    else if (e.key === 'ArrowLeft') this.snapTo((this.active - 1 + n) % n)
    else if (e.key === 'Enter' && document.activeElement === document.body) this.o.onSelect(this.active)
  }

  private pick(): number {
    this.ray.setFromCamera(this.pointer, this.camera)
    const hit = this.ray.intersectObjects(this.cards.map((c) => c.mesh), false)[0]
    return hit ? this.cards.findIndex((c) => c.mesh === hit.object) : -1
  }

  private click(_e: PointerEvent) {
    const i = this.pick()
    if (i < 0) return
    if (i === this.active) this.o.onSelect(i)
    else this.snapTo(i)
  }

  private sync() {
    const n = this.cards.length
    const k = ((Math.round(-this.rot / this.step) % n) + n) % n
    if (k !== this.active) { this.active = k; this.o.onActive(k) }
  }

  private tick = () => {
    if (this.target === null && !this.drag.on) {
      this.rot += this.vel
      this.vel *= 0.9
    }
    this.group.rotation.y = this.rot
    this.sync()
    // gentle tilt toward cursor
    if (!this.o.reduced) {
      this.tilt.x += (this.pointer.y * 0.06 - this.tilt.x) * 0.06
      this.tilt.y += (this.pointer.x * 0.08 - this.tilt.y) * 0.06
      this.scene.rotation.x = -this.tilt.x + 0.04
      this.scene.rotation.y = this.tilt.y
    }
    this.hovered = this.drag.on ? this.hovered : this.pick()
    this.o.canvas.style.cursor = this.hovered === this.active ? 'pointer' : this.hovered >= 0 ? 'grab' : 'default'
    const speed = Math.min(Math.abs(this.vel) * 6 + (this.drag.on ? 0.01 : 0), 0.035)
    for (const c of this.cards) {
      const front = c.index === this.active
      c.hover += ((c.index === this.hovered ? 1 : 0) - c.hover) * 0.12
      const u = c.mat.uniforms
      u.uSplit.value = c.hover * 0.011 + (front ? speed : speed * 0.6)
      u.uDir.value.set(this.pointer.x || 1, this.pointer.y * 0.4).normalize()
      // dim cards on the far side of the ring
      const worldAngle = Math.cos(c.index * this.step + this.rot)
      u.uDim.value = Math.max(0, Math.min(1, (0.2 - worldAngle) * 0.9))
    }
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    gsap.ticker.remove(this.tick)
    removeEventListener('resize', this.resize)
    removeEventListener('pointermove', this.onMove)
    removeEventListener('pointerup', this.onUp)
    removeEventListener('keydown', this.onKey)
    this.renderer.dispose()
  }
}
