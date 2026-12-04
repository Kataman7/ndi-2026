import { ANATOMY_BY_KEY, ANATOMY_STRUCTURES } from 'open-anatomy-3d'
import { BoxGeometry, Group, type Intersection, Mesh, MeshStandardMaterial, type Object3D } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_LAYERS, ZONE_STRUCTURES, hasWebGL, highlightsFor } from './anatomy'
import { frenchLabel } from './anatomyLabels'
import { applyFrame, applyLayers, pick, prepareModel, structureLabel } from './anatomyModel'

// The glTF layout of open-anatomy-3d: one group per system, a node per structure, meshes under it.
function fakeGltf() {
  const root = new Group()
  const tree: Record<string, string[]> = {
    skin: ['skin'],
    organs: ['heart', 'brain', 'lung_l', 'lung_r'],
    skeleton: ['forearm_l', 'femur_l'],
    muscles: ['shin_muscles_l'],
    vessels: ['arteries_arm_l'],
    nerves: [],
  }
  for (const [system, keys] of Object.entries(tree)) {
    const group = new Group()
    group.name = system
    root.add(group)
    for (const key of keys) {
      const node = new Group()
      node.name = key
      node.add(new Mesh(new BoxGeometry()))
      group.add(node)
    }
  }
  const stray = new Mesh(new BoxGeometry()) // a mesh outside the catalog is left alone
  stray.name = 'helper'
  root.add(stray)
  return root
}

// « skin » names both a system group and its structure node: look meshes up by their parent node.
function meshOf(root: Object3D, key: string) {
  let found: Mesh | undefined
  root.traverse((o) => {
    if (o instanceof Mesh && o.parent?.name === key) found = o
  })
  return found!
}
const mat = (root: Object3D, key: string) => meshOf(root, key).material as MeshStandardMaterial
const hit = (object: Object3D) => ({ object }) as Intersection

describe('anatomy', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('maps every zone onto structures that exist in the model catalog', () => {
    for (const keys of Object.values(ZONE_STRUCTURES)) for (const k of keys) expect(ANATOMY_BY_KEY[k]).toBeDefined()
  })

  it('turns zone statuses into highlighted structures, the worst status winning', () => {
    const h = highlightsFor({ coeur: 'critical', poumons: 'warning', tete: 'normal', bras_g: 'unavailable', corps: 'warning' })
    expect(Object.fromEntries(h.keys)).toEqual({ heart: 'critical', lung_l: 'warning', lung_r: 'warning' })
    expect(h.wholeBody).toBe('warning')
    expect(highlightsFor({ corps: 'critical' }).wholeBody).toBe('critical')
    expect(highlightsFor({}).wholeBody).toBeNull()
  })

  it('gives each structure its key, system and material; the skin is not pickable', () => {
    const root = fakeGltf()
    const model = prepareModel(root)
    expect([...model.groups.keys()].sort()).toEqual(['muscles', 'nerves', 'organs', 'skeleton', 'skin', 'vessels'])
    expect(model.parts.get('heart')?.system).toBe('organs')
    expect(meshOf(root, 'heart').userData).toMatchObject({ anatomyKey: 'heart', system: 'organs' })
    expect(mat(root, 'heart').color.getHexString()).toBe('b8352c')
    expect(mat(root, 'forearm_l').transparent).toBe(true)
    expect(meshOf(root, 'skin').material).toBe(model.skin)
    expect(meshOf(root, 'skin').renderOrder).toBe(10)
    expect((root.getObjectByName('helper') as Mesh).userData.anatomyKey).toBeUndefined()
  })

  it('hides switched-off layers but keeps alerted structures on screen', () => {
    const root = fakeGltf()
    const model = prepareModel(root)
    const off = { ...DEFAULT_LAYERS, skin: false, organs: false }
    applyLayers(model, off, highlightsFor({ coeur: 'critical' }))
    expect(model.groups.get('organs')?.visible).toBe(true)
    expect(meshOf(root, 'heart').visible).toBe(true)
    expect(meshOf(root, 'brain').visible).toBe(false)
    expect(model.groups.get('muscles')?.visible).toBe(false)
    expect(model.groups.get('skin')?.visible).toBe(false)

    applyLayers(model, off, highlightsFor({ corps: 'warning' })) // whole-body alerts need the skin
    expect(model.groups.get('skin')?.visible).toBe(true)
    expect(model.groups.get('organs')?.visible).toBe(false)
  })

  it('makes alerted structures pulse and tints the skin for whole-body alerts', () => {
    const root = fakeGltf()
    const model = prepareModel(root)
    applyFrame(model, highlightsFor({ coeur: 'critical', jambe_g: 'warning', corps: 'critical' }), 0)
    expect(mat(root, 'heart').emissive.getHexString()).toBe('ef4444')
    expect(mat(root, 'heart').emissiveIntensity).toBeCloseTo(0.42)
    expect(mat(root, 'shin_muscles_l').emissive.getHexString()).toBe('f59e0b')
    expect(mat(root, 'shin_muscles_l').opacity).toBe(1)
    expect(mat(root, 'brain').emissiveIntensity).toBe(0)
    expect(model.skin.uniforms.uAlertMix.value).toBeCloseTo(0.79)
    expect(model.skin.uniforms.uAlertColor.value.getHexString()).toBe('ef4444')

    applyFrame(model, highlightsFor({ corps: 'warning' }), 0, 'brain')
    expect(model.skin.uniforms.uAlertMix.value).toBeCloseTo(0.59)
    expect(mat(root, 'brain').emissive.getHexString()).toBe('ff7a2f')
    expect(mat(root, 'heart').emissiveIntensity).toBe(0)

    applyFrame(model, highlightsFor({}), 1)
    expect(model.skin.uniforms.uAlertMix.value).toBe(0)
    expect(mat(root, 'shin_muscles_l').opacity).toBe(0.85)
    expect(mat(root, 'shin_muscles_l').transparent).toBe(true)
  })

  it('picks the visible structure under the pointer, organs first', () => {
    const root = fakeGltf()
    prepareModel(root)
    const [skin, bone, heart, brain] = ['skin', 'forearm_l', 'heart', 'brain'].map((k) => meshOf(root, k))
    expect(pick([hit(skin), hit(bone), hit(heart)])).toBe('heart')
    expect(pick([hit(skin), hit(bone)])).toBe('forearm_l')
    brain.visible = false
    expect(pick([hit(brain)])).toBeNull()
    expect(pick([hit(root.getObjectByName('helper')!)])).toBeNull()
    expect(pick([])).toBeNull()
  })

  it('names every structure of the catalog in French, with its side', () => {
    for (const s of ANATOMY_STRUCTURES) expect(frenchLabel(s.label), s.label).toBeTruthy()
    expect(structureLabel('heart')).toBe('Cœur')
    expect(structureLabel('lung_l')).toBe('Poumon (G)')
    expect(structureLabel('arteries_arm_l')).toBe('Artères — bras gauche')
    expect(structureLabel('unknown')).toBe('unknown')
    expect(frenchLabel('Veins — Tail')).toBeNull()
    expect(frenchLabel('Wing (L)')).toBeNull()
  })

  it('detects WebGL', () => {
    expect(hasWebGL()).toBe(false) // jsdom
    vi.stubGlobal('WebGLRenderingContext', class {})
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    spy.mockReturnValue({} as RenderingContext)
    expect(hasWebGL()).toBe(true)
    spy.mockReturnValue(null)
    expect(hasWebGL()).toBe(false)
    spy.mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(hasWebGL()).toBe(false)
    spy.mockRestore()
  })
})
