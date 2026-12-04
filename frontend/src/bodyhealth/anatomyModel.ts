/* 3D anatomy logic on three.js objects, adapted from BodyGuard's AnatomyModel (itself adapted from
   open-anatomy-3d-react, MIT License, Copyright (c) 2026 MervinR07).
   Pure functions, no renderer: testable without WebGL. The WebGL glue is AnatomyScene.ts. */

import { ANATOMY_BY_KEY } from 'open-anatomy-3d'
import { Color, Mesh, MeshStandardMaterial, type Intersection, type Object3D, ShaderMaterial } from 'three'
import { type Highlight, LAYER_LABEL, type Layers, type MeshSystem } from './anatomy'
import { frenchLabel } from './anatomyLabels'

const SYSTEM_MATERIAL: Record<Exclude<MeshSystem, 'skin'>, { color: string; opacity: number; roughness: number }> = {
  skeleton: { color: '#efe6d2', opacity: 0.55, roughness: 0.7 },
  muscles: { color: '#b5463d', opacity: 0.85, roughness: 0.6 },
  organs: { color: '#c96f5d', opacity: 1, roughness: 0.45 },
  vessels: { color: '#c0392b', opacity: 1, roughness: 0.35 },
  nerves: { color: '#f2c14e', opacity: 1, roughness: 0.5 },
}
const TONE = { warning: new Color('#f59e0b'), critical: new Color('#ef4444') }
const HOVER = new Color('#ff7a2f')

// Translucent skin with a Fresnel rim; uAlertMix tints it for whole-body alerts (heat, dehydration).
export function makeSkinMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new Color('#e9b596') },
      uRim: { value: new Color('#d98c6a') },
      uAlertColor: { value: TONE.warning.clone() },
      uAlertMix: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uRim;
      uniform vec3 uAlertColor;
      uniform float uAlertMix;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.1);
        vec3 col = mix(mix(uColor, uRim, rim), uAlertColor, uAlertMix * (0.35 + 0.65 * rim));
        float light = 0.75 + 0.25 * max(dot(normalize(vNormal), normalize(vec3(0.3, 0.6, 0.8))), 0.0);
        float alpha = (0.07 + 0.5 * rim) + uAlertMix * (0.12 + 0.28 * rim);
        gl_FragColor = vec4(col * light, min(alpha, 0.88));
      }
    `,
  })
}

export type Part = { key: string; system: MeshSystem; meshes: Mesh[]; materials: MeshStandardMaterial[] }
export type Model = { root: Object3D; parts: Map<string, Part>; groups: Map<MeshSystem, Object3D>; skin: ShaderMaterial }

const noRaycast = () => {}

// Gives every mesh of the glTF scene its material and its structure key.
export function prepareModel(root: Object3D): Model {
  const parts = new Map<string, Part>()
  const groups = new Map<MeshSystem, Object3D>()
  const skin = makeSkinMaterial()
  root.traverse((obj) => {
    if (obj.parent === root && obj.name in LAYER_LABEL) groups.set(obj.name as MeshSystem, obj)
    if (!(obj instanceof Mesh)) return
    let owner: Object3D | null = obj
    while (owner && !ANATOMY_BY_KEY[owner.name]) owner = owner.parent
    if (!owner) return
    const info = ANATOMY_BY_KEY[owner.name]
    const system = info.system as MeshSystem
    obj.userData.anatomyKey = info.key
    obj.userData.system = system
    const part = parts.get(info.key) ?? { key: info.key, system, meshes: [], materials: [] }
    parts.set(info.key, part)
    part.meshes.push(obj)
    if (system === 'skin') {
      obj.material = skin
      obj.raycast = noRaycast // the skin never hides what is under the pointer
      obj.renderOrder = 10
      return
    }
    const base = SYSTEM_MATERIAL[system]
    const mat = new MeshStandardMaterial({
      color: new Color(info.color ?? base.color),
      roughness: base.roughness,
      metalness: 0,
      transparent: base.opacity < 1,
      opacity: base.opacity,
      depthWrite: base.opacity >= 1,
    })
    obj.material = mat
    part.materials.push(mat)
  })
  return { root, parts, groups, skin }
}

// Layer toggles; an alerted structure stays visible even when its layer is off (BodyGuard behaviour).
export function applyLayers(model: Model, layers: Layers, highlight: Highlight) {
  const skinOn = layers.skin || highlight.wholeBody !== null
  for (const [system, group] of model.groups) {
    const forced = [...model.parts.values()].some((p) => p.system === system && highlight.keys.has(p.key))
    group.visible = system === 'skin' ? skinOn : layers[system] || forced
  }
  for (const part of model.parts.values()) {
    const visible = part.system === 'skin' ? skinOn : layers[part.system] || highlight.keys.has(part.key)
    for (const mesh of part.meshes) mesh.visible = visible
  }
}

// One animation frame: pulsing emissive glow on alerted structures, whole-body tint on the skin.
export function applyFrame(model: Model, highlight: Highlight, t: number, hovered: string | null = null) {
  const pulse = 0.42 + 0.28 * Math.sin(t * 3.6)
  const skin = model.skin.uniforms
  if (highlight.wholeBody) {
    skin.uAlertColor.value.copy(TONE[highlight.wholeBody])
    const base = highlight.wholeBody === 'critical' ? 0.65 : 0.45
    skin.uAlertMix.value = base + 0.28 * (0.5 + 0.5 * Math.sin(t * 3.8))
  } else {
    skin.uAlertMix.value = 0
  }
  for (const part of model.parts.values()) {
    if (part.system === 'skin') continue
    const flag = highlight.keys.get(part.key)
    const lit = flag !== undefined || part.key === hovered
    const opacity = lit ? 1 : SYSTEM_MATERIAL[part.system].opacity
    for (const mat of part.materials) {
      if (part.key === hovered) {
        mat.emissive.copy(HOVER)
        mat.emissiveIntensity = 0.78
      } else if (flag) {
        mat.emissive.copy(TONE[flag])
        mat.emissiveIntensity = pulse
      } else {
        mat.emissiveIntensity = 0
      }
      if (mat.opacity !== opacity) {
        mat.opacity = opacity
        mat.transparent = opacity < 1
        mat.depthWrite = opacity >= 1
        mat.needsUpdate = true
      }
    }
  }
}

// The structure under the pointer: the nearest visible one, organs win over what surrounds them.
export function pick(hits: Intersection[]): string | null {
  const visible = hits.filter((h) => h.object.visible && h.object.userData.system && h.object.userData.system !== 'skin')
  const organ = visible.find((h) => h.object.userData.system === 'organs')
  return (organ ?? visible[0])?.object.userData.anatomyKey ?? null
}

// Display name of a structure: the catalog label (English, from the model) without changes.
export function structureLabel(key: string): string {
  const label = ANATOMY_BY_KEY[key]?.label
  return label ? (frenchLabel(label) ?? label) : key
}
