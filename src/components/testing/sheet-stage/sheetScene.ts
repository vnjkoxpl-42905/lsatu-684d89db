/**
 * The practice exam stage: answer sheets engraved in smoked glass, standing in slits of light on a polished floor.
 *
 * One sheet is a section. Three, with a wider gap after the second, are a practice test and its ten-minute break.
 * Everything is placed in CSS pixels (where the floor line is, how wide a unit is), so the page's own layout decides
 * where the objects stand. Nothing here runs a loop: whoever owns the scene calls render() when something changed.
 */
import {
  AddEquation, BufferAttribute, BufferGeometry, CanvasTexture, ClampToEdgeWrapping, CustomBlending, FrontSide, BackSide, GLSL3,
  HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NoBlending, NoColorSpace, OneFactor, OneMinusSrcAlphaFactor,
  OrthographicCamera, PerspectiveCamera, PlaneGeometry, RGBAFormat, RawShaderMaterial, Scene, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer,
} from 'three'

/* ---------------------------------------------------------------- the sheet */

export const SHEET = { w: 0.8, h: 1.06, d: 0.052, r: 0.016, bevel: 0.0055 }
export const GRID = { top: SHEET.h - 0.238, pitch: 0.0487, slots: 16, left: 0.078, block: 0.352, number: 0.052, option: 0.0475, ring: 0.0168 }
const SLIT = { h: 0.002, d: 0.085, over: 0.012 }
const TEX = 1024

/** Question counts per group: one group for LR, one per passage for RC. */
export type SheetSpec = { groups: number[]; title: string; note?: string }

/** Which printed row each question lands on. Groups never split across the two columns. */
export function layoutRows(groups: number[]) {
  const total = groups.reduce((sum, n) => sum + n, 0)
  const rows: { question: number; slot: number }[] = []
  let question = 0
  if (groups.length === 1) {
    const first = Math.ceil(total / 2)
    for (let i = 0; i < total; i++) rows.push({ question: ++question, slot: i < first ? i : GRID.slots + i - first })
    return rows
  }
  const half = Math.ceil(groups.length / 2), columns = [groups.slice(0, half), groups.slice(half)]
  const length = (column: number[]) => column.reduce((sum, n) => sum + n, 0)
  if (columns.some(column => length(column) > GRID.slots)) return layoutRows([total])
  columns.forEach((column, block) => {
    let slot = block * GRID.slots
    const gap = length(column) + column.length - 1 <= GRID.slots ? 1 : 0
    column.forEach((count, index) => {
      if (index) slot += gap
      for (let i = 0; i < count; i++) rows.push({ question: ++question, slot: slot++ })
    })
  })
  return rows
}

function drawSheet(canvas: HTMLCanvasElement, spec: SheetSpec) {
  const scale = TEX / SHEET.w
  canvas.width = TEX
  canvas.height = Math.round(SHEET.h * scale)
  const ctx = canvas.getContext('2d')!
  const X = (x: number) => x * scale, Y = (y: number) => (SHEET.h - y) * scale
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.globalCompositeOperation = 'lighter'
  ctx.textBaseline = 'alphabetic'
  // Red: rings, letters and question numbers. Green: the heading. Blue: the discs an answer fills.
  ctx.fillStyle = '#0f0'
  ctx.font = `400 ${0.125 * scale}px News693, Georgia, serif`
  ctx.fillText(spec.title, X(GRID.left - 0.004), Y(SHEET.h - 0.165))
  if (spec.note) {
    ctx.font = `500 ${0.031 * scale}px Inter693, sans-serif`
    ctx.textAlign = 'right'
    spec.note.split('\n').forEach((line, i) => ctx.fillText(line, X(SHEET.w - GRID.left + 0.012), Y(SHEET.h - 0.108 - i * 0.04)))
  }
  ctx.fillRect(X(GRID.left), Y(SHEET.h - 0.196), X(SHEET.w - GRID.left * 2 + 0.012), 0.0022 * scale)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const { question, slot } of layoutRows(spec.groups)) {
    const block = Math.floor(slot / GRID.slots), row = slot % GRID.slots
    const y = Y(GRID.top - (row + 0.5) * GRID.pitch), x0 = GRID.left + block * GRID.block
    ctx.fillStyle = '#f00'
    ctx.font = `500 ${0.0215 * scale}px Inter693, sans-serif`
    ctx.fillText(String(question), X(x0 + 0.014), y + scale * 0.0012)
    for (let o = 0; o < 5; o++) {
      const x = X(x0 + GRID.number + (o + 0.5) * GRID.option)
      ctx.strokeStyle = '#f00'
      ctx.lineWidth = 0.0028 * scale
      ctx.beginPath(); ctx.arc(x, y, GRID.ring * scale, 0, Math.PI * 2); ctx.stroke()
      ctx.fillStyle = '#a00'
      ctx.font = `500 ${0.0165 * scale}px Inter693, sans-serif`
      ctx.fillText('ABCDE'[o], x, y + scale * 0.0012)
      ctx.fillStyle = '#00f'
      ctx.beginPath(); ctx.arc(x, y, (GRID.ring + 0.0012) * scale, 0, Math.PI * 2); ctx.fill()
    }
  }
}

/** A flat slab with a softly rounded edge, smooth normals throughout, standing on y = 0. */
function slab(w: number, h: number, d: number, radius: number, bevel: number) {
  const outline: [number, number, number, number][] = []
  const corners: [number, number, number][] = [[w / 2 - radius, h - radius, 0], [-w / 2 + radius, h - radius, 1], [-w / 2 + radius, radius, 2], [w / 2 - radius, radius, 3]]
  for (const [cx, cy, quarter] of corners) for (let i = 0; i <= 8; i++) {
    const a = (quarter + i / 8) * Math.PI / 2, nx = Math.cos(a), ny = Math.sin(a)
    outline.push([cx + nx * radius, cy + ny * radius, nx, ny])
  }
  const profile: [number, number, number][] = [] // inset, z, angle toward the face
  for (let i = 0; i <= 5; i++) { const a = -Math.PI / 2 + i / 5 * Math.PI / 2; profile.push([bevel - bevel * Math.cos(a), -d / 2 + bevel + bevel * Math.sin(a), a]) }
  for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; profile.push([bevel - bevel * Math.cos(a), d / 2 - bevel + bevel * Math.sin(a), a]) }
  const position: number[] = [], normal: number[] = [], index: number[] = []
  const n = outline.length
  for (const [inset, z, a] of profile) for (const [x, y, nx, ny] of outline) {
    position.push(x - nx * inset, y - ny * inset, z)
    normal.push(nx * Math.cos(a), ny * Math.cos(a), Math.sin(a))
  }
  for (let p = 0; p < profile.length - 1; p++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = p * n + i, b = p * n + j, c = a + n, e = b + n
    index.push(a, b, c, b, e, c)
  }
  for (const side of [1, -1]) {
    const centre = position.length / 3
    position.push(0, h / 2, side * d / 2); normal.push(0, 0, side)
    for (const [x, y, nx, ny] of outline) { position.push(x - nx * bevel, y - ny * bevel, side * d / 2); normal.push(0, 0, side) }
    for (let i = 0; i < n; i++) { const a = centre + 1 + i, b = centre + 1 + (i + 1) % n; index.push(centre, side > 0 ? a : b, side > 0 ? b : a) }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3))
  geometry.setIndex(index)
  return geometry
}

/* ------------------------------------------------------------------ shaders */

const VERT = /* glsl */`
precision highp float;
in vec3 position; in vec3 normal;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float uMirror;
centroid out vec3 vLocal, vWorld, vNormal, vLocalNormal; // centroid: an edge one pixel wide is shaded on the glass, not beside it
void main() {
  vLocal = position; vLocalNormal = normal;
  vec4 world = modelMatrix * vec4(position, 1.);
  vWorld = world.xyz; vNormal = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(world.x, world.y * uMirror, world.z, 1.);
}`

/** The room the glass reflects: one overhead bank, two tall strips, a low horizon. */
const STUDIO = /* glsl */`
float bank(vec3 d, vec3 n, vec3 u, vec2 c, vec2 h, float s) {
  float t = dot(d, n); if (t <= 0.02) return 0.;
  vec3 p = d / t; vec3 v = cross(n, u);
  vec2 q = abs(vec2(dot(p, u), dot(p, v)) - c) - h;
  return smoothstep(s, -s, q.x) * smoothstep(s, -s, q.y);
}
vec3 studio(vec3 d) {
  float top = bank(d, vec3(0., 1., 0.), vec3(1., 0., 0.), vec2(0., .2), vec2(2.6, .55), .5);
  float key = bank(d, normalize(vec3(-1., .55, .75)), normalize(vec3(.75, 0., 1.)), vec2(.0, .25), vec2(.34, .85), .42);
  float strip = bank(d, normalize(vec3(1., .1, .30)), normalize(vec3(-.30, 0., 1.)), vec2(0., .1), vec2(.05, 1.4), .035);
  float rim = bank(d, normalize(vec3(.35, .3, -1.)), normalize(vec3(1., 0., .35)), vec2(0.), vec2(.7, .5), .4);
  vec3 c = vec3(.90, .96, 1.) * (top * 1.6 + key * .62 + strip * 3.6 + rim * 1.0);
  return c + vec3(.035, .040, .046) * (.4 + .6 * d.y);
}`

const GLASS = /* glsl */`
precision highp float;
centroid in vec3 vLocal, vWorld, vNormal, vLocalNormal;
uniform vec3 uCamera; uniform mat4 modelMatrix; uniform sampler2D uEtch; uniform vec3 uSlots[32];
uniform float uInner, uPower, uHead, uDim, uSoft; uniform vec3 uWarm;
uniform vec4 uGridA, uGridB; uniform vec3 uSize;
out vec4 color;
${STUDIO}
vec3 tint(float climb) { return mix(vec3(1., .74, .44), vec3(.96, .97, 1.), smoothstep(0., .72, climb)); }
float light(vec2 p) { // Light enters at the foot and thins as it climbs.
  return mix(1.25, .72, smoothstep(0., uSize.y, p.y));
}
/** A tall window across the room, caught slantwise in the polished face. It slides as the sheet turns. */
float window(vec2 p, vec3 r) {
  float s = dot(p - vec2(0., uSize.y * .5), vec2(.86, .51)) + r.x * .22 - .02;
  float pane = smoothstep(0., .008, s) * smoothstep(.34, .10, s) + .55 * smoothstep(-.075, -.068, s) * smoothstep(-.028, -.036, s);
  return pane * mix(.35, 1., smoothstep(.1, 1., p.y / uSize.y));
}
vec3 marks(vec2 p, float bias) {
  vec2 uv = vec2(p.x / uSize.x + .5, p.y / uSize.y);
  vec3 e = texture(uEtch, uv, bias).rgb;
  vec2 g = vec2(p.x + uSize.x * .5 - uGridA.x, uGridA.y - p.y);
  float block = step(uGridA.z - .012, g.x);
  float slot = floor(g.y / uGridA.w);
  float ring = .32, fill = 0., core = 0.;
  if (slot >= 0. && slot < 16.) {
    vec3 s = uSlots[int(block * 16. + slot)];
    float option = floor((g.x - block * uGridA.z - uGridB.x) / uGridB.y);
    ring = s.z;
    fill = abs(option - s.x) < .5 ? s.y : 0.;
    vec2 c = vec2(g.x - block * uGridA.z - uGridB.x - (option + .5) * uGridB.y, g.y - (slot + .5) * uGridA.w) / uGridB.z;
    core = mix(.34, 1.25, exp(-dot(c, c) * 1.9)); // hottest at the middle, like a lamp behind a pinhole
  }
  float lines = e.r * ring * (1. - fill * step(.01, e.b));
  return vec3(lines, e.b * fill * core, e.g * uHead);
}
void main() {
  vec3 V = normalize(uCamera - vWorld), N = normalize(vNormal);
  if (uInner > .5) N = -N;
  float nv = clamp(dot(N, V), 0., 1.);
  float F = .045 + .955 * pow(1. - nv, 5.);
  float face = smoothstep(.55, .98, abs(vLocalNormal.z));
  vec3 spec = studio(reflect(-V, N)) * F;
  float L = light(vLocal.xy) * uPower;
  vec3 c = vec3(0.); float a = 0.;
  float nz = abs(vLocalNormal.z);
  float cut = smoothstep(.04, .45, nz) * smoothstep(1., .82, nz); // the polished bevel
  float wall = 1. - smoothstep(.02, .30, nz);
  float climb = vLocal.y / uSize.y;
  vec3 T = tint(climb), H = uWarm;
  if (uInner > .5) {
    // The far wall and far edges, seen through the slab.
    float catchIt = dot(studio(reflect(-V, N)), vec3(.33));
    c = spec * .25 + T * L * (cut * (.10 + .26 * min(catchIt, 1.4)) + wall * .03);
    a = .10;
  } else {
    vec3 t = transpose(mat3(modelMatrix)) * refract(-V, N, 1. / 1.5);
    vec2 slip = t.xy / max(abs(t.z), .2) * uSize.z;
    float front = step(.5, vLocalNormal.z);
    vec3 m = marks(vLocal.xy, uSoft - .9) * front;
    vec3 ghost = marks(vLocal.xy + slip, 2.4 + uSoft) * front;
    float halo = texture(uEtch, vec2(vLocal.x / uSize.x + .5, climb), 5.).b;
    c = spec + L * face * (T * (m.x * .85 + m.z * 1.05 + ghost.x * .07 + ghost.z * .08) + mix(vec3(1., .70, .38), H, clamp(m.y * 1.15, 0., 1.)) * m.y * 2.5 + H * ghost.y * .12);
    float shine = dot(studio(reflect(-V, N)), vec3(.33));
    c += T * L * cut * (.14 + .55 * min(shine, 1.6) + .5 * pow(1. - nv, 2.));
    c += T * L * wall * (.020 + .22 * pow(1. - climb, 3.) + .06 * smoothstep(.95, 1., climb));
    c += L * face * (T * (.0035 + .050 * pow(1. - climb, 5.)) + H * .020 * halo * uSlots[6].y);
    c += vec3(.90, .96, 1.) * window(vLocal.xy, reflect(-V, N)) * face * front * .020;
    c = mix(c, min(c, vec3(1.1)), cut); // an edge brighter than white would undo its own antialiasing
    a = mix(.50, .58, face) + clamp(m.y, 0., 1.) * .3; // smoked glass, so a sheet behind reads as behind
  }
  color = vec4(c * uDim, a * uDim);
}`

const SLOT = /* glsl */`
precision highp float;
centroid in vec3 vLocal, vWorld, vNormal, vLocalNormal;
uniform float uPower, uDim; uniform vec2 uSpan;
out vec4 color;
void main() { // The slit in the floor the light comes out of. The glass stands in it.
  float across = abs(vLocal.z) / uSpan.y, along = smoothstep(uSpan.x, uSpan.x - .05, abs(vLocal.x));
  float line = exp(-pow(across / .34, 2.) * 2.2);
  color = vec4(vec3(1., .82, .58) * line * along * 1.5 * uPower * uDim, 0.);
}`

const QUAD = /* glsl */`
precision highp float; in vec3 position; out vec2 vUv;
void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`

const DOWN = /* glsl */`
precision highp float; in vec2 vUv; uniform sampler2D uMap; uniform vec2 uPx; out vec4 color;
void main() {
  vec3 c = texture(uMap, vUv).rgb * 4.;
  c += texture(uMap, vUv + uPx * vec2(1., 1.)).rgb + texture(uMap, vUv + uPx * vec2(-1., 1.)).rgb;
  c += texture(uMap, vUv + uPx * vec2(1., -1.)).rgb + texture(uMap, vUv + uPx * vec2(-1., -1.)).rgb;
  color = vec4(min(c / 8., vec3(24.)), 1.);
}`

const UP = /* glsl */`
precision highp float; in vec2 vUv; uniform sampler2D uMap, uBase; uniform vec2 uPx; uniform float uMix; out vec4 color;
void main() {
  vec3 c = vec3(0.);
  c += texture(uMap, vUv + uPx * vec2(-1., 0.) * 2.).rgb + texture(uMap, vUv + uPx * vec2(1., 0.) * 2.).rgb;
  c += texture(uMap, vUv + uPx * vec2(0., -1.) * 2.).rgb + texture(uMap, vUv + uPx * vec2(0., 1.) * 2.).rgb;
  c += (texture(uMap, vUv + uPx).rgb + texture(uMap, vUv - uPx).rgb + texture(uMap, vUv + uPx * vec2(-1., 1.)).rgb + texture(uMap, vUv + uPx * vec2(1., -1.)).rgb) * 2.;
  color = vec4(mix(texture(uBase, vUv).rgb, c / 12., uMix), 1.);
}`

const COMPOSITE = /* glsl */`
precision highp float; in vec2 vUv;
uniform sampler2D uMain, uMirrorMap, uBloom; uniform vec2 uStage; uniform float uGround, uScale; uniform vec4 uPoolA, uPoolB;
out vec4 color;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 film(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main() {
  vec2 px = vec2(vUv.x, 1. - vUv.y) * uStage;
  // Charcoal room: lighter top left, falling to near black.
  float d = clamp(dot(vUv - vec2(0., 1.), normalize(vec2(1., -.55))) / 1.05, 0., 1.);
  vec3 bg = mix(vec3(.0270, .0284, .0298), vec3(.0036, .0040, .0044), smoothstep(0., .8, d));
  float below = px.y - uGround;
  for (int i = 0; i < 2; i++) {
    vec4 pool = i == 0 ? uPoolA : uPoolB;
    vec2 q = (px - vec2(pool.x, uGround - 90. * uScale)) / vec2(pool.y, 210. * uScale);
    bg += vec3(.026, .027, .028) * pool.z * exp(-dot(q, q) * 1.4);
    vec2 f = (px - vec2(pool.x, uGround + 12.)) / vec2(pool.y * .92, 46. * uScale);
    bg += vec3(1., .74, .46) * .040 * pool.w * exp(-dot(f, f)) ;
  }
  float floorMask = smoothstep(-26., 40., below);
  bg *= mix(1., .70, floorMask);
  // Polished floor: the reflection softens the further it is from the object's foot.
  float away = max(below, 0.);
  float radius = away * .085;
  float lod = clamp(log2(1. + radius * .55), 0., 6.);
  vec3 r = vec3(0.); float w = 0.;
  for (int i = 0; i < 12; i++) {
    float f = (float(i) + .5) / 12.; float a = float(i) * 2.399963; float s = sqrt(f) * radius;
    vec2 o = vec2(cos(a) * 1., sin(a) * 1.5) * s / uStage;
    r += textureLod(uMirrorMap, vUv + o, lod * .75).rgb; w += 1.;
  }
  r /= w;
  vec3 wide = textureLod(uMirrorMap, vUv, 5.).rgb;
  float fade = exp(-away / 30.); // gone before it reaches the words under the glass
  bg += (r * .38 * fade + wide * .12 * exp(-away / 110.)) * smoothstep(-2., 3., below);
  vec4 m = texture(uMain, vUv);
  vec3 c = m.rgb + bg * (1. - m.a);
  c += texture(uBloom, vUv).rgb * .105;
  float vig = smoothstep(1.25, .35, length((vUv - .5) * vec2(1., .82)));
  c *= mix(.72, 1., vig);
  c = film(c * 1.05);
  c = pow(c, vec3(1. / 2.2));
  c += (hash(gl_FragCoord.xy) - .5) * (1.6 / 255.);
  color = vec4(c, 1.);
}`

const WARM = new Vector3(1.0, 0.86, 0.66)

/* -------------------------------------------------------------------- scene */

export type GroupPose = { x: number; angle: number; spread: number; pause: number; depth: number; power: number; dim: number; fill: number; ring: number; head: number; pulse: number }
export type StagePose = { ground: number; unit: number; eye: number; distance: number; groups: [GroupPose, GroupPose] }

type Sheet = { outer: Mesh; inner: Mesh; uniforms: Record<string, { value: unknown }>; canvas: HTMLCanvasElement; texture: CanvasTexture; rows: ReturnType<typeof layoutRows>; group: 0 | 1; order: number; slots: Vector3[] }

/** A fixed, invented pattern. It is decoration and never an answer key. */
const PATTERN = '203142013240312403124031420312'

export function createSheetScene(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'low-power' })
  renderer.autoClear = false
  renderer.setClearColor(0x000000, 0)
  const scene = new Scene(), floor = new Scene()
  const camera = new PerspectiveCamera()
  camera.matrixAutoUpdate = false
  const shared = { uCamera: { value: new Vector3() }, uMirror: { value: 1 }, uWarm: { value: WARM } }
  const glassGeometry = slab(SHEET.w, SHEET.h, SHEET.d, SHEET.r, SHEET.bevel)
  const blend = { transparent: true, depthWrite: false, depthTest: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const

  const sheets: Sheet[] = [0, 1, 1, 1].map((group, i) => {
    const etch = document.createElement('canvas')
    etch.width = etch.height = 4
    const texture = new CanvasTexture(etch)
    texture.colorSpace = NoColorSpace
    texture.generateMipmaps = true
    texture.minFilter = LinearMipmapLinearFilter
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    const slots = Array.from({ length: GRID.slots * 2 }, () => new Vector3(-9, 0, 0))
    const uniforms = {
      ...shared, uEtch: { value: texture }, uSlots: { value: slots }, uPower: { value: 1 }, uHead: { value: 1 }, uDim: { value: 1 }, uSoft: { value: 0 },
      uGridA: { value: [GRID.left, GRID.top, GRID.block, GRID.pitch] }, uGridB: { value: [GRID.number, GRID.option, GRID.ring, 0] }, uSize: { value: new Vector3(SHEET.w, SHEET.h, SHEET.d) },
    }
    const material = (inner: number) => new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: VERT, fragmentShader: GLASS, uniforms: { ...uniforms, uInner: { value: inner } }, side: inner ? BackSide : FrontSide, ...blend })
    const inner = new Mesh(glassGeometry, material(1)), outer = new Mesh(glassGeometry, material(0))
    inner.frustumCulled = outer.frustumCulled = false
    scene.add(inner, outer)
    return { inner, outer, uniforms, canvas: etch, texture, rows: [], group: group as 0 | 1, order: i ? i - 1 : 0, slots }
  })

  const slits = sheets.map(() => {
    const w = SHEET.w + SLIT.over * 2
    const mesh = new Mesh(slab(w, SLIT.h, SLIT.d, 0.0009, 0.0004), new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: VERT, fragmentShader: SLOT, uniforms: { ...shared, uPower: { value: 1 }, uDim: { value: 1 }, uSpan: { value: new Vector2(w / 2, SLIT.d / 2) } }, side: FrontSide, ...blend }))
    mesh.frustumCulled = false
    floor.add(mesh)
    return mesh
  })

  const target = (samples: number, mip = false) => new WebGLRenderTarget(4, 4, { type: HalfFloatType, format: RGBAFormat, samples, depthBuffer: false, minFilter: mip ? LinearMipmapLinearFilter : LinearFilter, magFilter: LinearFilter, generateMipmaps: mip, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping })
  const main = target(4), mirror = target(0, true)
  const downs = Array.from({ length: 6 }, () => target(0)), ups = Array.from({ length: 5 }, () => target(0))

  const quadScene = new Scene(), quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const quad = new Mesh(new PlaneGeometry(2, 2))
  quad.frustumCulled = false
  quadScene.add(quad)
  const pass = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) => new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending })
  const down = pass(DOWN, { uMap: { value: null }, uPx: { value: new Vector2() } })
  const up = pass(UP, { uMap: { value: null }, uBase: { value: null }, uPx: { value: new Vector2() }, uMix: { value: 0.5 } })
  const composite = pass(COMPOSITE, {
    uMain: { value: main.texture }, uMirrorMap: { value: mirror.texture }, uBloom: { value: ups[0].texture }, uStage: { value: new Vector2(1, 1) }, uGround: { value: 0 }, uScale: { value: 1 },
    uPoolA: { value: [0, 1, 0, 0] }, uPoolB: { value: [0, 1, 0, 0] },
  })
  const run = (material: RawShaderMaterial, to: WebGLRenderTarget | null) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(quadScene, quadCamera) }

  let width = 1, height = 1

  function resize(w: number, h: number, dpr: number) {
    width = w; height = h
    renderer.setPixelRatio(dpr)
    renderer.setSize(w, h, false)
    const W = Math.round(w * dpr), H = Math.round(h * dpr)
    main.setSize(W, H)
    mirror.setSize(Math.ceil(W / 2), Math.ceil(H / 2))
    downs.forEach((t, i) => t.setSize(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1))))
    ups.forEach((t, i) => t.setSize(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1))))
  }

  function setSheet(i: number, spec: SheetSpec) {
    const sheet = sheets[i]
    sheet.rows = layoutRows(spec.groups)
    drawSheet(sheet.canvas, spec)
    sheet.texture.dispose()
    sheet.texture.needsUpdate = true
  }

  function render(pose: StagePose) {
    const { ground, unit: U, eye, distance: D } = pose
    const near = 0.5, px0 = width / 2, horizon = ground - eye / U, k = U * near / D
    camera.projectionMatrix.makePerspective(-px0 * k, (width - px0) * k, horizon * k, -(height - horizon) * k, near, 40)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.matrix.copy(new Matrix4().makeTranslation(0, eye, D))
    camera.matrixWorldNeedsUpdate = true
    shared.uCamera.value.set(0, eye, D)

    sheets.forEach((sheet, i) => {
      const g = pose.groups[sheet.group]
      const step = SHEET.w * Math.cos(g.angle) + g.spread
      const local = sheet.group ? (sheet.order - 1) * step + (sheet.order === 2 ? g.pause / 2 : -g.pause / 2) : 0
      const x = (g.x - width / 2) * U + local, z = sheet.group ? (sheet.order === 2 ? g.depth * 2.15 : sheet.order * g.depth) : 0
      sheet.inner.visible = sheet.outer.visible = slits[i].visible = g.dim > 0.004 && sheet.rows.length > 0
      for (const mesh of [sheet.inner, sheet.outer]) { mesh.position.set(x, 0, z); mesh.rotation.y = g.angle }
      const far = g.depth < 0 ? -sheet.order : sheet.order // the farthest sheet is drawn first
      sheet.inner.renderOrder = 20 + sheet.group * 10 + far * 2; sheet.outer.renderOrder = sheet.inner.renderOrder + 1
      sheet.uniforms.uPower.value = g.power; sheet.uniforms.uDim.value = g.dim; sheet.uniforms.uHead.value = g.head
      sheet.uniforms.uSoft.value = Math.max(0, -z) * 0.9
      sheet.slots.forEach(s => s.set(-9, 0, 0))
      sheet.rows.forEach(({ question, slot }, q) => {
        const start = sheet.group ? (sheet.order * 0.27 + (sheet.order === 2 ? 0.14 : 0)) : 0, span = sheet.group ? 0.32 : 0.94
        const t = Math.min(1, Math.max(0, (g.fill - start - q / sheet.rows.length * span) / 0.04))
        // A soft crest of light that runs down the rows once, in the order the questions are answered.
        const crest = Math.exp(-(((start + q / sheet.rows.length * span) / 1.0 - (g.pulse * 1.3 - 0.15)) ** 2) / 0.007)
        sheet.slots[slot].set(Number(PATTERN[(question * 7 + i * 5) % PATTERN.length]), t * (1 + crest * 0.9), g.ring * (1 + crest * 0.8))
      })
      const slit = slits[i]
      slit.position.set(x, 0, z); slit.rotation.y = g.angle
      const u = (slit.material as RawShaderMaterial).uniforms
      u.uPower.value = g.power; u.uDim.value = g.dim
    })

    const both = (to: WebGLRenderTarget, m: number) => {
      shared.uMirror.value = m
      for (const mesh of [...sheets.flatMap(s => [s.inner, s.outer]), ...slits]) {
        const inner = sheets.some(s => s.inner === mesh)
        ;(mesh.material as RawShaderMaterial).side = (inner !== m < 0) ? BackSide : FrontSide
      }
      renderer.setRenderTarget(to); renderer.clear()
      renderer.render(floor, camera); renderer.render(scene, camera)
    }
    both(mirror, -1)
    both(main, 1)

    let source = main.texture
    downs.forEach((t, i) => { down.uniforms.uMap.value = source; down.uniforms.uPx.value.set(1 / (i ? downs[i - 1].width : main.width), 1 / (i ? downs[i - 1].height : main.height)); run(down, t); source = t.texture })
    let low = downs[5]
    for (let i = 4; i >= 0; i--) { up.uniforms.uMap.value = low.texture; up.uniforms.uBase.value = downs[i].texture; up.uniforms.uPx.value.set(1 / low.width, 1 / low.height); up.uniforms.uMix.value = 0.62; run(up, ups[i]); low = ups[i] }

    const c = composite.uniforms
    c.uStage.value.set(width, height); c.uGround.value = ground; c.uScale.value = Math.min(1, 1 / (258 * U))
    pose.groups.forEach((g, i) => { (i ? c.uPoolB : c.uPoolA).value = [g.x, (i ? 1.66 : 0.74) / U, 0.35 + g.power * 0.65 * g.dim, g.power * g.dim] })
    run(composite, null)
  }

  function dispose() {
    for (const mesh of [...sheets.flatMap(sheet => [sheet.inner, sheet.outer]), ...slits]) { mesh.geometry.dispose(); (mesh.material as RawShaderMaterial).dispose() }
    for (const item of [quad.geometry, down, up, composite, main, mirror, ...downs, ...ups, ...sheets.map(sheet => sheet.texture)]) item.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return { renderer, resize, setSheet, render, dispose }
}
