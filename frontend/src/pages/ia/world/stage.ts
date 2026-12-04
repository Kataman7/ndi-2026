// The model on screen: a sky, the relief, the pieces standing on it, a camera a person can
// turn. Everything it shows is handed to it (hour, colours, weather, who walks); it owns no
// data of its own.

import { Camera, Geometry, Mat4, Mesh, Program, Renderer, Transform, Triangle, Vec3 } from 'ogl'
import type { Shape } from './build'
import { STOPS } from '../gates'
import { rgb } from './build'
import { along, AWAY, RIGHT, ROUTES, SITES, type Spot } from './geo'
import * as glsl from './glsl'
import { ELIM, heightAt } from './land'
import { actor, BARRIER_POST, BARRIER_YAW, scenery, SPOTS } from './pieces'
import { course, direction, discElevation, hexToRgb, lightElevation } from './sky'
import { flight, GATES, onTrack, TONES, type Signal } from './trail'

export type Look = {
  hour: number
  colours: Record<string, string>
  night: number
  storm: boolean
  wind: number
  walking: boolean
  cut: boolean // the AI link is cut: the barrier is down
}
export type Pin = { x: number; y: number; seen: boolean }
export const PIN_IDS = ['sun', 'camp', 'summit', 'canyon', 'explorer', 'rover', 'scout', ...STOPS.map((s) => `stop-${s.id}` as const)] as const
export type Pins = Record<(typeof PIN_IDS)[number], Pin>
export type Stage = {
  show(look: Look): void
  resize(width: number, height: number): void
  turn(dx: number, dy: number): void
  sway(px: number): void
  rest(asleep: boolean): void
  signal(request: Signal): void // a request leaves the relay
  insist(): void // the person asked for the model: never give it up for being slow
  focus(stop: number | null): void // fly to a checkpoint, or back home
  overview(on: boolean): void // rise above the model and look at it as a map, north up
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
const NOON_LIT = hexToRgb('#f4a85f')
const FRAME_MS = 30 // the pieces move at about thirty pictures a second
const PIXELS = 1_600_000 // no more than this many to shade, whatever the screen
const SLOW_S = 0.12 // a picture that takes longer than this is a slow one

export type Hooks = {
  onPins: (pins: Pins) => void
  onSlow: () => void // the device cannot keep up, even with the lighter model
  insist: boolean
}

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

// Where the three that move stand at a given second, and the way they face.
export function cast(seconds: number, walking: boolean) {
  const trail = ROUTES['dune-trail']
  const round = (seconds / 90) % 1
  const out = round < 0.5
  const part = walking ? 0.09 + 0.36 * (1 - Math.abs(2 * round - 1)) : 0 // out of the camp, up the trail, and back
  const lead = along(trail, part)
  const follow = along(trail, Math.max(0, part - (out ? 0.06 : -0.06)))
  const sign = out ? 1 : -1
  const a = seconds * 0.22
  const scout: Spot = [SPOTS.patrol[0] + 0.12 * Math.cos(a), SPOTS.patrol[1] + 0.12 * Math.sin(a)]
  return {
    explorer: walking
      ? { at: lead.at, yaw: Math.atan2(lead.heading[0] * sign, lead.heading[1] * sign), hop: 0.004 * Math.abs(Math.sin(seconds * 7)) }
      : { at: SPOTS.explorer, yaw: Math.atan2(-AWAY[0], -AWAY[1]), hop: 0 },
    rover: walking
      ? { at: follow.at, yaw: Math.atan2(-follow.heading[1] * sign, follow.heading[0] * sign), hop: 0 }
      : { at: SPOTS.rover, yaw: 0.5, hop: 0 },
    scout: { at: scout, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)), hop: 0 },
  }
}

const LAMPS = { camp: [0.093, 0.032, 0.014], rover: 0.078, scout: 0.06 }
// Seen from the sky, north up like the mission map: the camp, both destinations, the routes.
export function fromTheSky(wide: boolean) {
  const x = (SITES.dune[0] + SITES.canyon[0]) / 2
  const z = (SITES.dune[1] + SITES.canyon[1]) / 2 - 0.2
  // Not quite from the zenith: standing a little to the south keeps the north at the top.
  return { eye: [x, 11, z + 0.8], target: [x, 0, z], shift: wide ? 0.4 : 0, clear: 1 }
}

const FLIGHTS = 10 // requests in the air at once
const SPACING = 0.28 // seconds between two requests leaving the relay

// Where the eye stands to look at a checkpoint from close by.
export function closeUp(stop: number, wide: boolean) {
  const [gx, gz] = GATES[stop]
  const gy = heightAt(gx, gz)
  const back = Math.hypot(HOME.eye[0] - gx, HOME.eye[2] - gz)
  const [ex, ez] = [(HOME.eye[0] - gx) / back, (HOME.eye[2] - gz) / back]
  // On wide screens the checkpoint stands right of the instrument card: the eye looks to its left.
  const aside = wide ? 0.11 : 0
  return {
    eye: [gx + ex * 0.44 - RIGHT[0] * aside, gy + 0.1, gz + ez * 0.44 - RIGHT[1] * aside],
    target: [gx - RIGHT[0] * aside, gy + 0.045, gz - RIGHT[1] * aside],
    shift: 0,
    clear: 0,
  }
}

export function createStage(canvas: HTMLCanvasElement, { onPins, onSlow, insist }: Hooks): Stage {
  const renderer = new Renderer({ canvas, antialias: true, dpr: 1 })
  if (!renderer.isWebgl2) throw new Error('WebGL2 is not available')
  const gl = renderer.gl
  // Without a graphics card the browser draws 3D on the processor, far too slowly for this model.
  const named = gl.getExtension('WEBGL_debug_renderer_info')
  const card = String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  if (!insist && /swiftshader|llvmpipe|software/i.test(card)) throw new Error('no graphics card')
  const camera = new Camera(gl, { fov: HOME.fov, near: 0.02, far: 60 })
  const scene = new Transform()

  // One set of values for every shader: the light, the colours of the hour, the weather.
  const tone = () => ({ value: [0, 0, 0] as number[] })
  const u = {
    uLight: tone(), uLit: tone(), uShade: tone(), uSand: tone(), uPan: tone(), uHaze: tone(), uSun: tone(), uTint: tone(), uStreak: tone(),
    uTop: tone(), uMid: tone(), uLow: tone(), uFar: tone(), uDisc: tone(), uEye: { value: camera.position as unknown as number[] },
    uUnproject: { value: new Mat4() }, uFrame: { value: [0, 0] }, uSteps: { value: 10 }, uHeight: { value: 1 }, uNight: { value: 0 },
    uMoon: { value: 0 }, uSpan: { value: 0.2 }, uTime: { value: 0 }, uStorm: { value: 0 }, uWind: { value: 0 }, uClear: { value: 0 },
  }
  const program = (vertex: string, fragment: string, more: object = {}) => new Program(gl, { vertex, fragment, uniforms: u, cullFace: false, ...more })

  const backdrop = new Mesh(gl, {
    geometry: new Triangle(gl),
    program: program(glsl.SKY_VERTEX, glsl.SKY_FRAGMENT, { depthTest: false, depthWrite: false }),
    frustumCulled: false,
    renderOrder: -1,
  })
  backdrop.setParent(scene)

  const { position, cell, index } = grid()
  const ground = new Mesh(gl, {
    geometry: new Geometry(gl, { position: { size: 2, data: position }, cell: { size: 1, data: cell }, index: { data: index } }),
    program: program(glsl.LAND_VERTEX, glsl.LAND_FRAGMENT),
    frustumCulled: false,
  })
  ground.setParent(scene)

  // The pieces, and their shadows: the same mesh drawn flat on the ground, kept only where it darkens.
  const solid = program(glsl.PIECE_VERTEX, glsl.PIECE_FRAGMENT)
  const shadow = program(glsl.SHADOW_VERTEX, glsl.SHADOW_FRAGMENT, { transparent: true, depthWrite: false })
  shadow.setBlendFunc(gl.ONE, gl.ONE)
  const darkest = (gl as unknown as WebGL2RenderingContext).MIN
  shadow.setBlendEquation(darkest, darkest)
  const stand = (shape: Shape) => {
    const geometry = new Geometry(gl, {
      position: { size: 3, data: new Float32Array(shape.position) },
      normal: { size: 3, data: new Float32Array(shape.normal) },
      colour: { size: 3, data: new Float32Array(shape.colour) },
      glow: { size: 1, data: new Float32Array(shape.glow) },
      ground: { size: 1, data: new Float32Array(shape.ground) },
      shade: { size: 1, data: new Float32Array(shape.shade) },
    })
    const node = new Transform()
    new Mesh(gl, { geometry, program: solid, frustumCulled: false }).setParent(node)
    new Mesh(gl, { geometry, program: shadow, frustumCulled: false }).setParent(node)
    node.setParent(scene)
    return node
  }
  stand(scenery())
  const actors = { explorer: stand(actor('explorer')), rover: stand(actor('rover')), scout: stand(actor('scout')) }
  const arm = stand(actor('barrier'))
  arm.position.set(BARRIER_POST[0], heightAt(BARRIER_POST[0], BARRIER_POST[1]) + 0.043, BARRIER_POST[1])
  arm.rotation.y = BARRIER_YAW

  // Lamps at night: the lantern of the camp and its pool of light, the beacons of the robots.
  const lamps = [
    { tint: [1, 0.72, 0.36], size: 0.14 },
    { tint: [0.8, 0.5, 0.2], size: -0.3 },
    { tint: [0.35, 1, 0.6], size: 0.035 },
    { tint: [0.55, 0.85, 1], size: 0.04 },
  ]
  const corners = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]
  const lampAt = new Float32Array(lamps.length * 18)
  const halos = new Geometry(gl, {
    position: { size: 3, data: lampAt },
    corner: { size: 2, data: new Float32Array(lamps.flatMap(() => corners)) },
    look: { size: 4, data: new Float32Array(lamps.flatMap(({ tint, size }) => Array.from({ length: 6 }, () => [...tint, size]).flat())) },
  })
  const glowing = program(glsl.HALO_VERTEX, glsl.HALO_FRAGMENT, { transparent: true, depthWrite: false })
  glowing.setBlendFunc(gl.ONE, gl.ONE)
  new Mesh(gl, { geometry: halos, program: glowing, frustumCulled: false, renderOrder: 2 }).setParent(scene)
  const light = (i: number, x: number, y: number, z: number) => {
    for (let k = 0; k < 6; k++) lampAt.set([x, y, z], i * 18 + k * 3)
  }

  // Requests on the track, and the flash of each checkpoint.
  const orbCount = FLIGHTS + GATES.length
  const orbAt = new Float32Array(orbCount * 18)
  const orbLook = new Float32Array(orbCount * 24)
  const orbFade = new Float32Array(orbCount * 6)
  const orbs = new Geometry(gl, {
    position: { size: 3, data: orbAt },
    corner: { size: 2, data: new Float32Array(Array.from({ length: orbCount }, () => corners).flat()) },
    look: { size: 4, data: orbLook },
    fade: { size: 1, data: orbFade },
  })
  new Mesh(gl, {
    geometry: orbs,
    program: program(glsl.ORB_VERTEX, glsl.ORB_FRAGMENT, { transparent: true, depthWrite: false }),
    frustumCulled: false,
    renderOrder: 3,
  }).setParent(scene)
  const orb = (i: number, at: number[], tint: number[], size: number, fade: number) => {
    for (let k = 0; k < 6; k++) {
      orbAt.set(at, i * 18 + k * 3)
      orbLook.set([...tint, size], i * 24 + k * 4)
      orbFade[i * 6 + k] = fade
    }
  }
  const flights: { request: Signal; born: number }[] = []
  let slot = 0 // when the next request may leave the relay

  new Mesh(gl, {
    geometry: new Triangle(gl),
    program: program(glsl.SKY_VERTEX, glsl.DUST_FRAGMENT, { transparent: true, depthTest: false, depthWrite: false }),
    frustumCulled: false,
  }).setParent(scene)

  let look: Look | null = null
  let width = 1
  let height = 1
  let dirty = true
  let asleep = false
  let frame = 0
  let last = 0
  let painted = -1000
  let storm = 0
  let closed = 0 // 0 when the barrier is up, 1 when it is down
  let focused: number | null = null
  let above = false
  let stubborn = insist
  let slow = 0 // slow pictures in a row
  let lean = false // the lighter model: no shadows cast by the dunes, fewer pixels
  const angle = { goal: 0, sway: 0 }
  const lift = { goal: 0 }
  const pose = { eye: [...HOME.eye], target: [...HOME.target], shift: 0, clear: 0 }
  const span = { left: 0, right: 0 } // bearings of the sun's course across the frame
  const probe = new Vec3()
  const pins = Object.fromEntries(PIN_IDS.map((id) => [id, { x: 0, y: 0, seen: false }])) as Pins

  // Where the eye stands at home for a given turn of the model, and what it looks at.
  const home = (turn: number, raise: number) => {
    const [ex, ey, ez] = HOME.eye
    const [tx, ty, tz] = HOME.target
    const dx = ex - tx
    const dz = ez - tz
    const c = Math.cos(turn)
    const s = Math.sin(turn)
    return { eye: [tx + dx * c - dz * s, ey + raise * 1.6, tz + dx * s + dz * c], target: [tx, ty - raise * 0.25, tz], shift: 0, clear: 0 }
  }
  const wanted = () => {
    if (focused !== null) return closeUp(focused, width > 700)
    return above ? fromTheSky(width > 700) : home(angle.goal + angle.sway, lift.goal)
  }
  const aim = ({ eye, target, shift }: { eye: number[]; target: number[]; shift: number }) => {
    camera.projectionMatrix[8] = -shift // the lens slides so the subject clears the instrument card
    camera.position.set(eye[0], eye[1], eye[2])
    camera.lookAt(target as [number, number, number])
    camera.updateMatrixWorld()
  }

  const bearingAt = (ndcX: number) => {
    probe.set(ndcX, 0.3, 0.5)
    camera.unproject(probe)
    return Math.atan2(probe.z - camera.position.z, probe.x - camera.position.x)
  }

  const frameCamera = () => {
    // A narrow screen needs a wider lens to hold the camp and the dune together.
    camera.perspective({ fov: width / height > 1.7 ? HOME.fov : 44, aspect: width / height })
    aim(home(0, 0))
    // On wide screens the sun keeps to the right of the instrument card.
    span.left = bearingAt(width > 700 ? 0.3 : -0.75)
    span.right = bearingAt(0.9)
    u.uFrame.value = [bearingAt(-1), bearingAt(1)]
    probe.set(0, 1, 0.5)
    camera.unproject(probe)
    probe.sub(camera.position).normalize()
    u.uSpan.value = Math.max(0.08, probe.y)
  }

  const pin = (id: keyof Pins, x: number, y: number, z: number) => {
    probe.set(x, y, z)
    camera.project(probe)
    const spot = pins[id]
    spot.x = (probe.x * 0.5 + 0.5) * width
    spot.y = (0.5 - probe.y * 0.5) * height
    spot.seen = probe.z < 1 && Math.abs(probe.x) < 1.02 && Math.abs(probe.y) < 1.02
  }

  const paint = (time: number) => {
    if (!look) return
    const { colours } = look
    const pick = (name: string) => hexToRgb(colours[name])
    const { body, along: gone, climb } = course(look.hour)
    const bearing = span.left + (span.right - span.left) * gone
    const middle = (span.left + span.right) / 2
    const lit = pick('--lit')
    const low = pick('--sky-low')
    const ratio = lit.map((v, i) => Math.min(1.1, v / NOON_LIT[i]))
    const grey = (ratio[0] + ratio[1] + ratio[2]) / 3
    const disc = direction(bearing, discElevation(climb))

    u.uTop.value = pick('--sky-top')
    u.uMid.value = pick('--sky-mid')
    u.uLow.value = low
    u.uSun.value = pick('--sun')
    u.uFar.value = pick('--far')
    u.uHaze.value = pick('--far').map((v, i) => v * 0.55 + low[i] * 0.45)
    u.uDisc.value = disc
    u.uNight.value = look.night
    u.uMoon.value = body === 'lune' ? 1 : 0
    u.uTime.value = time / 1000
    u.uLight.value = direction(middle + (bearing - middle) * SWING, lightElevation(climb))
    u.uLit.value = lit
    u.uShade.value = pick('--shade')
    u.uSand.value = pick('--sand')
    u.uPan.value = pick('--pan')
    u.uStreak.value = pick('--streak')
    u.uTint.value = ratio.map((v) => grey + (v - grey) * 0.6)
    u.uHeight.value = height * renderer.dpr
    u.uStorm.value = storm
    u.uWind.value = Math.min(1, look.wind / 60)
    u.uClear.value = pose.clear

    const seconds = time / 1000
    const places = cast(seconds, look.walking)
    for (const who of ['explorer', 'rover', 'scout'] as const) {
      const { at, yaw, hop } = places[who]
      actors[who].position.set(at[0], heightAt(at[0], at[1]) + hop, at[1])
      actors[who].rotation.y = yaw
    }
    const [lx, ly, lz] = LAMPS.camp
    light(0, lx, ly, lz)
    light(1, lx, 0.004, lz)
    light(2, actors.rover.position.x, actors.rover.position.y + LAMPS.rover, actors.rover.position.z)
    light(3, actors.scout.position.x, actors.scout.position.y + LAMPS.scout, actors.scout.position.z)
    halos.attributes.position.needsUpdate = true

    // The barrier comes down when a person cuts the link.
    arm.rotation.z = 1.35 * (1 - closed)

    // Each request in the air, then the flash of each checkpoint it reached.
    const flashes = GATES.map(() => ({ power: 0, tint: [0, 0, 0] }))
    for (let i = 0; i < FLIGHTS; i++) {
      const one = flights[i]
      const age = one ? seconds - one.born : -1
      if (!one || age < 0) {
        orb(i, [0, 0, 0], [0, 0, 0], 0, 0)
        continue
      }
      const { part, fade, flash } = flight(one.request, age)
      const [x, z] = onTrack(part)
      const tint = rgb(TONES[one.request.tone])
      orb(i, [x, heightAt(x, z) + 0.04, z], tint, 0.03, fade)
      const gate = flashes[one.request.cut ? 0 : one.request.end]
      if (flash > gate.power) Object.assign(gate, { power: flash, tint })
      const warned = one.request.flagged === undefined ? null : flashes[one.request.flagged]
      const near = 1 - Math.min(1, Math.abs(part - (one.request.flagged ?? 0)) / 0.6)
      if (warned && near > warned.power) Object.assign(warned, { power: near, tint: rgb(TONES.flagged) })
    }
    GATES.forEach(([x, z], i) => orb(FLIGHTS + i, [x, heightAt(x, z) + 0.1, z], flashes[i].tint, 0.05 + 0.07 * flashes[i].power, flashes[i].power * 0.85))
    orbs.attributes.position.needsUpdate = true
    orbs.attributes.look.needsUpdate = true
    orbs.attributes.fade.needsUpdate = true

    aim(pose)
    u.uUnproject.value.inverse(camera.projectionViewMatrix)
    renderer.render({ scene, camera })

    // Tell the page where things are, so it can pin a label on them and offer the sun to grab.
    const eye = camera.position
    pin('sun', eye.x + disc[0] * 20, eye.y + disc[1] * 20, eye.z + disc[2] * 20)
    pin('camp', SPOTS.tent[0], 0.11, SPOTS.tent[1])
    pin('summit', ELIM[0], heightAt(ELIM[0], ELIM[1]) + 0.2, ELIM[1])
    pin('canyon', SITES.canyon[0], heightAt(SITES.canyon[0], SITES.canyon[1]) + 0.2, SITES.canyon[1])
    pin('explorer', actors.explorer.position.x, actors.explorer.position.y + 0.09, actors.explorer.position.z)
    pin('rover', actors.rover.position.x, actors.rover.position.y + 0.095, actors.rover.position.z)
    pin('scout', actors.scout.position.x, actors.scout.position.y + 0.085, actors.scout.position.z)
    STOPS.forEach((stop, i) => {
      const [x, z] = GATES[i]
      pin(`stop-${stop.id}`, x, heightAt(x, z) + (i === 0 ? 0.165 : i === STOPS.length - 1 ? 0.15 : 0.118), z)
    })
    onPins(pins)
  }

  const size = () => {
    const budget = Math.sqrt((lean ? PIXELS / 2 : PIXELS) / (width * height))
    renderer.dpr = Math.min(window.devicePixelRatio || 1, lean ? 1 : 1.5, budget)
    renderer.setSize(width, height)
    frameCamera()
    dirty = true
  }

  const tick = (time: number) => {
    frame = requestAnimationFrame(tick)
    if (asleep) return
    const since = (time - last) / 1000
    const dt = Math.min(0.1, since)
    last = time
    // Too slow? First a lighter model; if that is not enough, the page goes back to the drawing.
    slow = since > SLOW_S && since < 1.5 ? slow + 1 : Math.max(0, slow - 1)
    if (slow >= 5 && !stubborn) {
      slow = 0
      if (lean) return onSlow()
      lean = true
      u.uSteps.value = 0
      size()
    }
    // The eye glides to where it is wanted: home, turned by a person, or close to a checkpoint.
    const goal = wanted()
    const ease = 1 - Math.exp(-dt * 4.5)
    let gap = 0
    for (const part of ['eye', 'target'] as const) {
      for (let i = 0; i < 3; i++) {
        gap += Math.abs(goal[part][i] - pose[part][i])
        pose[part][i] += (goal[part][i] - pose[part][i]) * ease
      }
    }
    for (const part of ['shift', 'clear'] as const) {
      gap += Math.abs(goal[part] - pose[part])
      pose[part] += (goal[part] - pose[part]) * ease
    }
    const moving = gap > 0.0006
    storm += ((look?.storm ? 1 : 0) - storm) * (1 - Math.exp(-dt * 1.5))
    closed += ((look?.cut ? 1 : 0) - closed) * (1 - Math.exp(-dt * 6))
    while (flights.length && flight(flights[0].request, time / 1000 - flights[0].born).over) flights.shift()
    if (!dirty && !moving && time - painted < FRAME_MS) return
    dirty = false
    painted = time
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
      size()
    },
    insist() {
      stubborn = true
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
    signal(request) {
      const now = last / 1000
      slot = Math.max(now, slot) + SPACING
      flights.push({ request, born: slot })
      if (flights.length > FLIGHTS) flights.shift()
    },
    focus(stop) {
      focused = stop
    },
    overview(on) {
      above = on
    },
    dispose() {
      cancelAnimationFrame(frame)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
