// The model on screen: a sky, the relief, a camera a person can turn. Everything it shows is
// handed to it (hour, colours); it owns no data of its own.

import { Camera, Geometry, Mat4, Mesh, Program, Renderer, Transform, Triangle, Vec3 } from 'ogl'
import { LAND_FRAGMENT, LAND_VERTEX, SKY_FRAGMENT, SKY_VERTEX } from './glsl'
import { course, direction, discElevation, hexToRgb, lightElevation } from './sky'

export type Look = { hour: number; colours: Record<string, string>; night: number }
export type SunSpot = { x: number; y: number; seen: boolean }
export type Stage = {
  show(look: Look): void
  resize(width: number, height: number): void
  turn(dx: number, dy: number): void
  sway(px: number): void
  rest(asleep: boolean): void
  dispose(): void
}

// The eye stands east-north-east of the camp and looks toward the sand sea: the camp in front,
// Elim Dune on the right, the canyon out of frame on the left until the model is turned.
const HOME = { eye: [1.24, 0.3, -0.84], target: [-1.32, 0.22, 0.72], fov: 30 }
// The light swings wider than the disc does, so the dunes change sides through the day.
const SWING = 3.6
const TURN = { min: -0.5, max: 0.5, lift: 0.5 }
const GRID = 300
const REACH = 10

// A flat grid, finer near the middle of the stage; the graphics card lifts it into relief.
export function grid(size = GRID): { position: Float32Array; cell: Float32Array; index: Uint32Array } {
  const side = size + 1
  const position = new Float32Array(side * side * 2)
  const cell = new Float32Array(side * side)
  const spread = (i: number) => {
    const s = (i / size) * 2 - 1
    return Math.sign(s) * Math.abs(s) ** 1.5 * REACH
  }
  const step = (i: number) => (spread(Math.min(size, i + 1)) - spread(Math.max(0, i - 1))) / 4
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      position[(j * side + i) * 2] = spread(i) + HOME.target[0]
      position[(j * side + i) * 2 + 1] = spread(j) + HOME.target[2]
      cell[j * side + i] = Math.max(step(i), step(j))
    }
  }
  const index = new Uint32Array(size * size * 6)
  let k = 0
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const a = j * side + i
      index.set([a, a + side, a + 1, a + 1, a + side, a + side + 1], k)
      k += 6
    }
  }
  return { position, cell, index }
}

export function createStage(canvas: HTMLCanvasElement, onSun: (spot: SunSpot) => void): Stage {
  const renderer = new Renderer({ canvas, antialias: true, dpr: Math.min(window.devicePixelRatio || 1, 1.5) })
  if (!renderer.isWebgl2) throw new Error('WebGL2 is not available')
  const gl = renderer.gl
  const camera = new Camera(gl, { fov: HOME.fov, near: 0.02, far: 60 })
  const scene = new Transform()

  const tone = () => ({ value: [0, 0, 0] })
  const sky = new Program(gl, {
    vertex: SKY_VERTEX,
    fragment: SKY_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uUnproject: { value: new Mat4() }, uEye: tone(), uTop: tone(), uMid: tone(), uLow: tone(), uSun: tone(),
      uFar: tone(), uHaze: tone(), uDisc: tone(), uNight: { value: 0 }, uMoon: { value: 0 }, uSpan: { value: 0.2 }, uTime: { value: 0 },
    },
  })
  const backdrop = new Mesh(gl, { geometry: new Triangle(gl), program: sky, frustumCulled: false, renderOrder: -1 })
  backdrop.setParent(scene)

  const relief = new Program(gl, {
    vertex: LAND_VERTEX,
    fragment: LAND_FRAGMENT,
    cullFace: false,
    uniforms: {
      uLight: tone(), uLit: tone(), uShade: tone(), uSand: tone(), uPan: tone(), uHaze: tone(), uSun: tone(),
      uSteps: { value: 14 }, uHeight: { value: 1 },
    },
  })
  const { position, cell, index } = grid()
  const ground = new Mesh(gl, {
    geometry: new Geometry(gl, { position: { size: 2, data: position }, cell: { size: 1, data: cell }, index: { data: index } }),
    program: relief,
    frustumCulled: false,
  })
  ground.setParent(scene)

  let look: Look | null = null
  let width = 1
  let height = 1
  let dirty = true
  let asleep = false
  let frame = 0
  let last = 0
  const angle = { now: 0, goal: 0, sway: 0 }
  const lift = { now: 0, goal: 0 }
  const span = { left: 0, right: 0 } // bearings of the sun's course across the frame
  const unproject = new Mat4()
  const probe = new Vec3()

  // Where the eye stands for a given turn of the model, and what it sees.
  const aim = (turn: number, raise: number) => {
    const [ex, ey, ez] = HOME.eye
    const [tx, ty, tz] = HOME.target
    const dx = ex - tx
    const dz = ez - tz
    const c = Math.cos(turn)
    const s = Math.sin(turn)
    camera.position.set(tx + dx * c - dz * s, ey + raise * 1.6, tz + dx * s + dz * c)
    camera.lookAt([tx, ty - raise * 0.25, tz])
    camera.updateMatrixWorld()
  }

  const bearingAt = (ndcX: number) => {
    probe.set(ndcX, 0.3, 0.5)
    camera.unproject(probe)
    return Math.atan2(probe.z - camera.position.z, probe.x - camera.position.x)
  }

  const frameCamera = () => {
    camera.perspective({ aspect: width / height })
    aim(0, 0)
    // On wide screens the sun keeps to the right of the instrument card.
    span.left = bearingAt(width > 700 ? 0.3 : -0.75)
    span.right = bearingAt(0.9)
    probe.set(0, 1, 0.5)
    camera.unproject(probe)
    probe.sub(camera.position).normalize()
    sky.uniforms.uSpan.value = Math.max(0.08, probe.y)
  }

  const paint = (time: number) => {
    if (!look) return
    const { colours } = look
    const pick = (name: string) => hexToRgb(colours[name])
    const { body, along, climb } = course(look.hour)
    const bearing = span.left + (span.right - span.left) * along
    const haze = pick('--far').map((v, i) => v * 0.55 + pick('--sky-low')[i] * 0.45)

    sky.uniforms.uTop.value = pick('--sky-top')
    sky.uniforms.uMid.value = pick('--sky-mid')
    sky.uniforms.uLow.value = pick('--sky-low')
    sky.uniforms.uSun.value = pick('--sun')
    sky.uniforms.uFar.value = pick('--far')
    sky.uniforms.uHaze.value = haze
    sky.uniforms.uDisc.value = direction(bearing, discElevation(climb))
    sky.uniforms.uNight.value = look.night
    sky.uniforms.uMoon.value = body === 'lune' ? 1 : 0
    sky.uniforms.uTime.value = time / 1000

    const middle = (span.left + span.right) / 2
    relief.uniforms.uLight.value = direction(middle + (bearing - middle) * SWING, lightElevation(climb))
    relief.uniforms.uLit.value = pick('--lit')
    relief.uniforms.uShade.value = pick('--shade')
    relief.uniforms.uSand.value = pick('--sand')
    relief.uniforms.uPan.value = pick('--pan')
    relief.uniforms.uHaze.value = haze
    relief.uniforms.uSun.value = pick('--sun')
    relief.uniforms.uHeight.value = height * renderer.dpr

    aim(angle.now + angle.sway, lift.now)
    unproject.inverse(camera.projectionViewMatrix)
    sky.uniforms.uUnproject.value = unproject
    sky.uniforms.uEye.value = camera.position
    renderer.render({ scene, camera, sort: true })

    // Tell the page where the sun is, so a person can grab it.
    const [sx, sy, sz] = sky.uniforms.uDisc.value as number[]
    probe.set(camera.position.x + sx * 20, camera.position.y + sy * 20, camera.position.z + sz * 20)
    camera.project(probe)
    onSun({ x: (probe.x * 0.5 + 0.5) * width, y: (0.5 - probe.y * 0.5) * height, seen: probe.z < 1 && Math.abs(probe.x) < 1 })
  }

  const tick = (time: number) => {
    frame = requestAnimationFrame(tick)
    if (asleep) return
    const dt = Math.min(0.1, (time - last) / 1000)
    last = time
    const ease = 1 - Math.exp(-dt * 7)
    const moving = Math.abs(angle.goal - angle.now) + Math.abs(lift.goal - lift.now) > 0.0004
    if (moving) {
      angle.now += (angle.goal - angle.now) * ease
      lift.now += (lift.goal - lift.now) * ease
    }
    const twinkling = (look?.night ?? 0) > 0.05 && Math.floor(time / 90) !== Math.floor((time - dt * 1000) / 90)
    if (!dirty && !moving && !twinkling) return
    dirty = false
    paint(time)
  }
  frame = requestAnimationFrame(tick)

  return {
    show(next) {
      look = next
      dirty = true
    },
    resize(w, h) {
      width = Math.max(1, w)
      height = Math.max(1, h)
      renderer.setSize(width, height)
      frameCamera()
      dirty = true
    },
    turn(dx, dy) {
      angle.goal = Math.min(TURN.max, Math.max(TURN.min, angle.goal + dx * 0.0035))
      lift.goal = Math.min(TURN.lift, Math.max(0, lift.goal + dy * 0.003))
    },
    sway(px) {
      angle.sway = px * 0.035
      dirty = true
    },
    rest(sleep) {
      asleep = sleep
      dirty = true
    },
    dispose() {
      cancelAnimationFrame(frame)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
