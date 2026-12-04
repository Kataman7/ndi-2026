/* WebGL glue for the 3D anatomy: renderer, camera, orbit controls, model loading.
   Plain three.js (no react-three-fiber) so it runs with Preact. Loaded on demand
   by Anatomy3D.tsx; all the logic it drives lives in anatomy.ts. */

import modelUrl from 'open-anatomy-3d/models/anatomy-male.glb?url'
import {
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Timer,
  Vector2,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Highlight, Layers } from './anatomy'
import { type Model, applyFrame, applyLayers, pick, prepareModel, structureLabel } from './anatomyModel'

export type SceneEvents = {
  onProgress: (pct: number) => void
  onReady: () => void
  onError: (message: string) => void
  onHover: (label: string | null) => void // display name of the structure under the pointer
}

const TARGET_Y = 0.89 // middle of the 1.78 m body
const HALF_HEIGHT = 0.98 // half the body plus a margin: head to toes always in view
const HALF_WIDTH = 0.52 // arms included
const HOVER_EVERY_MS = 80 // raycasting 135 meshes on every mouse move is wasteful

export class AnatomyScene {
  private renderer: WebGLRenderer
  private camera = new PerspectiveCamera(30, 1, 0.05, 50)
  private scene = new Scene()
  private controls: OrbitControls
  private timer = new Timer()
  private resize: ResizeObserver
  private model: Model | null = null
  private layers: Layers | null = null
  private highlight: Highlight = { keys: new Map(), wholeBody: null }
  private hovered: string | null = null
  private lastPick = 0
  private moved = false // once the user orbits or zooms, resizing no longer reframes
  private host: HTMLElement
  private events: SceneEvents

  constructor(host: HTMLElement, events: SceneEvents) {
    this.host = host
    this.events = events
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    host.prepend(this.renderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.addEventListener('start', this.onStart)
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.08,
      minDistance: 0.6,
      maxDistance: 5.5,
      minPolarAngle: Math.PI * 0.12,
      maxPolarAngle: Math.PI * 0.88,
      rotateSpeed: 0.7,
      zoomSpeed: 0.8,
    })

    this.scene.add(new HemisphereLight('#ffffff', '#8fa5b9', 1.25))
    for (const [x, y, z, power] of [
      [2, 4, 3, 1.95],
      [-3, 2, -2, 0.85],
      [0, 1, -4, 0.65],
    ]) {
      const light = new DirectionalLight('#ffffff', power)
      light.position.set(x, y, z)
      this.scene.add(light)
    }

    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.fit()
    this.renderer.domElement.addEventListener('pointermove', this.onPointer)
    this.renderer.domElement.addEventListener('pointerleave', this.onLeave)
    this.renderer.setAnimationLoop(this.frame)
    this.load()
  }

  update(layers: Layers, highlight: Highlight) {
    this.layers = layers
    this.highlight = highlight
    if (this.model) applyLayers(this.model, layers, highlight)
  }

  resetView() {
    this.moved = false
    const tan = Math.tan(((this.camera.fov / 2) * Math.PI) / 180)
    const distance = Math.max(HALF_HEIGHT / tan, HALF_WIDTH / (tan * this.camera.aspect))
    this.camera.position.set(0, TARGET_Y + 0.04, distance)
    this.controls.target.set(0, TARGET_Y, 0)
  }

  dispose() {
    this.renderer.setAnimationLoop(null)
    this.resize.disconnect()
    this.controls.removeEventListener('start', this.onStart)
    this.controls.dispose()
    this.renderer.domElement.removeEventListener('pointermove', this.onPointer)
    this.renderer.domElement.removeEventListener('pointerleave', this.onLeave)
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private load() {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    loader.load(
      modelUrl,
      (gltf) => {
        this.model = prepareModel(gltf.scene)
        this.scene.add(gltf.scene)
        if (this.layers) applyLayers(this.model, this.layers, this.highlight)
        this.events.onReady()
      },
      (e) => e.total && this.events.onProgress(Math.round((e.loaded / e.total) * 100)),
      (err) => this.events.onError(err instanceof Error ? err.message : String(err)),
    )
  }

  private fit() {
    const { clientWidth: w, clientHeight: h } = this.host
    if (!w || !h) return
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
    if (!this.moved) this.resetView()
  }

  private frame = (time?: number) => {
    this.timer.update(time)
    this.controls.update()
    if (this.model) applyFrame(this.model, this.highlight, this.timer.getElapsed(), this.hovered)
    this.renderer.render(this.scene, this.camera)
  }

  private onPointer = (e: PointerEvent) => {
    const now = performance.now()
    if (!this.model || e.buttons || now - this.lastPick < HOVER_EVERY_MS) return
    this.lastPick = now
    const rect = this.renderer.domElement.getBoundingClientRect()
    const ndc = new Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    const ray = new Raycaster()
    ray.setFromCamera(ndc, this.camera)
    this.setHovered(pick(ray.intersectObject(this.model.root, true)))
  }

  private onLeave = () => this.setHovered(null)

  private onStart = () => {
    this.moved = true
  }

  private setHovered(key: string | null) {
    if (key === this.hovered) return
    this.hovered = key
    this.events.onHover(key && structureLabel(key))
  }
}
