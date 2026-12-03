// The shaders of the model. LAND mirrors land.ts line for line: the same relief, evaluated by
// the graphics card for every pixel, which keeps the crests of the dunes razor sharp.

import { CANYON, ELIM, PAN } from './land'

const f = (n: number) => n.toFixed(5)

const LAND = /* glsl */ `
const vec2 ELIM = vec2(${f(ELIM[0])}, ${f(ELIM[1])});
const vec2 CANYON = vec2(${f(CANYON[0])}, ${f(CANYON[1])});
const vec2 PAN = vec2(${f(PAN.x)}, ${f(PAN.z)});
const vec2 PAN_R = vec2(${f(PAN.rx)}, ${f(PAN.rz)});

float ridge(float t) {
  float u = fract(t);
  return u < .68 ? u / .68 : (1. - u) / .32;
}

// x: height in kilometres. y: how much of it is dune. z: depth into the canyon.
vec3 land(vec2 p) {
  float x = p.x, z = p.y;
  float n1 = sin(.9 * x + 1.7 * sin(.5 * z + 1.));
  float n2 = sin(.7 * z - 1.3 * sin(.6 * x + 2.));
  float h = .008 * (n1 + n2);

  float u = -.92 * x + .38 * z;
  float sea = smoothstep(1., 2.3, u + .3 * n1);
  float across = (.94 * x + .34 * z) / .78 + .4 * n2 + .2 * sin(1.9 * z + .4);
  float crest = pow(ridge(across), 1.3);
  float swell = .6 + .4 * sin(1.5 * z + 1.3 * n1 + .8 * across);
  float dune = sea * (.16 + .34 * smoothstep(1.5, 6., u)) * crest * swell;

  vec2 d = p - ELIM;
  float r = length(d);
  float spiral = 1. - abs(sin(1.5 * atan(d.y, d.x) + 1.8 * r + .5));
  float arms = 1. + (spiral - 1.) * smoothstep(.04, .34, r);
  float foot = 1. - smoothstep(.75, 1.15, r);
  dune += .5 * exp(-(r * r) / .6) * foot * (.42 + .58 * pow(arms, .8));

  h += dune;
  h *= smoothstep(.06, .4, length(p));

  float bed = CANYON.y + .16 * sin(2.3 * (x - CANYON.x)) + .05 * sin(6.1 * x);
  float reach = 1. - smoothstep(1.1, 1.7, abs(x - CANYON.x - .2));
  float cut = (1. - smoothstep(.02, .085, abs(z - bed))) * reach;
  h -= .11 * cut;

  return vec3(h, clamp((dune - .012) / .07, 0., 1.), cut);
}

float grain(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
`

export const SKY_VERTEX = /* glsl */ `#version 300 es
precision highp float;
in vec2 position;
out vec2 vNdc;
void main() {
  vNdc = position;
  gl_Position = vec4(position, 0., 1.);
}
`

export const SKY_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vNdc;
out vec4 colour;
uniform mat4 uUnproject;
uniform vec3 uEye, uTop, uMid, uLow, uSun, uFar, uHaze, uDisc;
uniform float uNight, uMoon, uSpan, uTime;
${LAND}
void main() {
  vec4 far = uUnproject * vec4(vNdc, 1., 1.);
  vec3 dir = normalize(far.xyz / far.w - uEye);
  float up = dir.y;
  float bearing = atan(dir.z, dir.x);

  float k = clamp(up / uSpan, 0., 1.);
  vec3 c = mix(uLow, uMid, smoothstep(0., .55, k));
  c = mix(c, uTop, smoothstep(.3, 1., k));

  // The Milky Way and the stars, which twinkle.
  vec3 axis = normalize(vec3(.42, .46, -.78));
  float band = dot(dir, axis);
  float river = exp(-band * band / .016) * (.65 + .35 * sin(bearing * 9. + up * 30.));
  c += vec3(.8, .84, 1.) * .1 * river * uNight;
  vec2 cell = vec2(bearing, up) * 46.;
  vec2 id = floor(cell);
  float seed = grain(id);
  vec2 at = fract(cell) - .5 - (vec2(grain(id + 7.), grain(id + 13.)) - .5) * .7;
  float size = .035 + .06 * grain(id + 3.);
  float star = step(.8 - .12 * river, seed) * smoothstep(size, 0., length(at));
  float twinkle = .7 + .3 * sin(uTime * (1. + 3. * seed) + seed * 40.);
  c += vec3(1., .97, .9) * star * twinkle * uNight * smoothstep(.0, .04, up);

  // The sun, or the moon with its seas.
  float away = acos(clamp(dot(dir, uDisc), -1., 1.));
  float radius = .056;
  c = mix(c, uSun, (.34 - .2 * uMoon) * exp(-pow(away / (radius * 3.4), 2.)));
  float disc = smoothstep(radius + .0012, radius - .0012, away);
  vec3 face = uSun;
  if (uMoon > .5) {
    vec3 east = normalize(cross(vec3(0., 1., 0.), uDisc));
    vec3 north = cross(uDisc, east);
    vec2 q = vec2(dot(dir, east), dot(dir, north)) / radius;
    float seas = smoothstep(.3, .22, length(q - vec2(-.25, .22))) + smoothstep(.2, .14, length(q - vec2(.32, -.1)))
      + smoothstep(.15, .1, length(q - vec2(-.05, -.42)));
    face = mix(uSun, uSun * vec3(.86, .84, .78), clamp(seas, 0., 1.));
  }
  c = mix(c, face, disc);

  // Far dunes on the horizon, washed by the air; the sun sets behind them.
  float skyline = .011 + .009 * sin(bearing * 9. + 1.) + .005 * sin(bearing * 23. + 2.);
  c = mix(c, mix(uFar, uLow, .28), smoothstep(skyline + .0012, skyline - .0012, up));
  if (up < 0.) c = uHaze;

  c += (grain(gl_FragCoord.xy) - .5) * .028;
  colour = vec4(c, 1.);
}
`

export const LAND_VERTEX = /* glsl */ `#version 300 es
precision highp float;
in vec2 position;
in float cell;
uniform mat4 viewMatrix, projectionMatrix;
out vec3 vAt;
${LAND}
void main() {
  // The mesh is coarser than the crests are sharp: it takes the relief averaged over one cell,
  // which keeps the skylines smooth. The sharpness comes back in the shading, pixel by pixel.
  vec2 dx = vec2(cell, 0.), dz = vec2(0., cell);
  float h = .25 * (land(position + dx).x + land(position - dx).x + land(position + dz).x + land(position - dz).x);
  vAt = vec3(position.x, h, position.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.);
}
`

export const LAND_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vAt;
out vec4 colour;
uniform vec3 cameraPosition, uLight, uLit, uShade, uSand, uPan, uHaze, uSun;
uniform float uSteps, uHeight;
${LAND}
void main() {
  vec2 p = vAt.xz;
  float e = clamp(.7 * length(fwidth(p)), .003, .06);
  vec3 here = land(p);
  vec3 n = normalize(vec3(here.x - land(p + vec2(e, 0.)).x, e, here.x - land(p + vec2(0., e)).x));
  float facing = dot(n, uLight);

  // Shadows cast by the relief: walk toward the light and see whether a dune stands in the way.
  float open = 1.;
  vec2 toLight = normalize(uLight.xz);
  float rise = uLight.y / max(length(uLight.xz), .0001);
  float t = .02;
  for (int i = 0; i < 14; i++) {
    if (float(i) >= uSteps) break;
    float clear = here.x + rise * t + .003 - land(p + toLight * t).x;
    open = min(open, 9. * clear / t);
    t *= 1.38;
  }
  float lit = smoothstep(.0, .14, facing) * clamp(open, 0., 1.);

  float pan = (1. - smoothstep(.72, 1., length((p - PAN) / PAN_R))) * (1. - here.y);
  vec3 bright = mix(mix(uSand, uLit, here.y), uPan, pan);
  vec3 dark = mix(mix(mix(uSand, uShade, .5), uShade, here.y), mix(uPan, uShade, .45), pan);
  dark = mix(dark, uShade * .72, here.z);
  // A little sky light on the faces that look up, so shaded dunes keep their volume.
  dark *= .86 + .2 * n.y;
  bright *= .93 + .1 * clamp(facing, 0., 1.);
  vec3 c = mix(dark, bright, lit);

  // Wind ripples and darker patches on the sand near the eye.
  float near = 1. - smoothstep(.5, 1.9, distance(cameraPosition, vAt));
  float ripple = sin((p.x * .94 + p.y * .34) * 620. + 4. * sin(p.y * 31. + p.x * 9.));
  float patches = sin(p.x * 7. + 2. * sin(p.y * 5.)) * sin(p.y * 6.3 + 1.);
  c *= 1. - .035 * near * smoothstep(.2, 1., ripple) - .03 * (.5 + .5 * patches) * (1. - here.y);

  // A thread of light along the crests, where the lit face meets the shaded one.
  float crest = (1. - smoothstep(.0, .05, abs(facing - .07))) * here.y;
  c = mix(c, mix(uLit, uSun, .45), .3 * crest * clamp(open, 0., 1.));

  // The air between the eye and the dunes.
  float away = distance(cameraPosition, vAt);
  c = mix(c, uHaze, .88 * (1. - exp(-pow(away / 9.5, 1.7))));

  // The foreground melts into the sand of the page below.
  c = mix(c, uSand, smoothstep(.2, 0., gl_FragCoord.y / uHeight));
  c += (grain(gl_FragCoord.xy) - .5) * .034;
  colour = vec4(c, 1.);
}
`
