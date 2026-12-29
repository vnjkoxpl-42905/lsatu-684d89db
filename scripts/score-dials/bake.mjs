// Renders the parts of the Smart score dials to src/components/student693/assets/dials.
// Run it only to change how the dials look:  node scripts/score-dials/bake.mjs
// The camera and the lean of the ring are repeated in src/components/student693/scoreDial.ts, which moves the parts.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const fragment = `
precision highp float;
uniform float size, side, part; // part: 0 the dial unlit, 1 the dial fully lit, 2 the bead alone
uniform vec3 metal, light;
const float TAU = 6.2831853, R = .885, WORLD = .625;

// Into the ring's own space: x and y lie in its plane, z points out of its face. The two dials lean opposite ways.
vec3 local(vec3 p){
  float s = .29552 * side;
  p.xy = vec2(.95534 * p.x + s * p.y, .95534 * p.y - s * p.x);
  return vec3(p.x, .81388 * p.y - .58104 * p.z, .58104 * p.y + .81388 * p.z);
}
float box(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
// x: distance. y: 1 world, 2 ring, 3 bead.
vec2 scene(vec3 p){
  if (part > 1.5) return vec2(length(p) - .116, 3.);
  vec3 q = local(p);
  vec2 c = vec2(length(q.xy) - R, q.z), hit = vec2(length(p) - WORLD, 1.);
  float ring = max(box(c, vec2(.086, .046), .020), -box(c - vec2(0., .052), vec2(.036, .026), .006));
  return ring < hit.x ? vec2(ring, 2.) : hit;
}
vec3 normal(vec3 p){
  vec2 e = vec2(.0012, -.0012);
  return normalize(e.xyy * scene(p + e.xyy).x + e.yyx * scene(p + e.yyx).x + e.yxy * scene(p + e.yxy).x + e.xxx * scene(p + e.xxx).x);
}
float shade(vec3 p, vec3 l){
  float k = 1., t = .04;
  for (int i = 0; i < 24; i++){ float d = scene(p + l * t).x; k = min(k, 9. * d / t); t += clamp(d, .03, .2); }
  return clamp(k, 0., 1.);
}
// What the metal reflects: a night sky, the glow along the horizon, the sun, and one soft light overhead.
vec3 sky(vec3 r, vec3 sun){
  vec3 c = mix(vec3(.035, .04, .055), vec3(.20, .22, .28), smoothstep(-.2, 1., r.y));
  c += vec3(1., .56, .27) * exp(-pow((r.y + .12) * 3.6, 2.)) * (.45 + .55 * r.x * side);
  c += vec3(1., .90, .74) * pow(max(dot(r, sun), 0.), 40.) * 4.5;
  return c + vec3(.95, .97, 1.) * smoothstep(.80, .97, dot(r, normalize(vec3(-.35 * side, .8, .62)))) * 1.5;
}
void main(){
  bool on = part > .5;
  float frame = part > 1.5 ? .125 : 1.13;
  vec3 ro = vec3(0., 0., 3.6), rd = normalize(vec3((gl_FragCoord.xy / size * 2. - 1.) * frame, -3.6)), sun = normalize(vec3(.80 * side, .16, .42));
  float t = 2.3; vec2 h = vec2(1.);
  for (int i = 0; i < 90; i++){ h = scene(ro + rd * t); if (h.x < .0006 || t > 5.) break; t += h.x * .9; }
  if (h.x > .003){
    // The light the groove throws around itself, where the ray passes through the ring's plane.
    vec3 o = local(ro), d = local(rd), q = o + d * ((.04 - o.z) / d.z);
    float g = part > .5 && part < 1.5 ? exp(-abs(length(q.xy) - R) * 17.) * .36 : 0.;
    gl_FragColor = vec4(light * g, g);
    return;
  }
  vec3 p = ro + rd * t, n = normal(p), r = reflect(rd, n), q = local(p), c;
  float sh = part > 1.5 ? 1. : shade(p + n * .01, sun), lit = max(dot(n, sun), 0.) * sh, edge = pow(1. - max(dot(n, -rd), 0.), 3.);
  if (h.y < 1.5){
    // Backlit, like the planet: dark in the middle for the number, with the low sun caught along one edge.
    float bands = sin(p.y * 34. + p.x * 9. + sin(p.x * 7.) * .8) * .5 + .5, low = max(dot(n, normalize(vec3(.86 * side, -.50, .06))), 0.);
    c = vec3(.0050, .0058, .0085) * (.7 + bands * .6) + vec3(.10, .12, .17) * edge * .55;
    c += mix(vec3(1., .42, .13), light, .25) * (pow(low, 5.) * .20 + pow(low, 2.) * edge * 1.7);
  } else if (h.y < 2.5){
    float a = fract(atan(q.x, q.y) / TAU + 1.), w = abs(length(q.xy) - R), mark = min(fract(a * 10.), 1. - fract(a * 10.)) / 10. * TAU * R;
    // The rim dims where the score has not reached, so the lit part reads at a glance.
    c = (metal * sky(r, sun) * (.40 + .60 * sh) * .85 + metal * (.018 + .16 * lit)) * (on ? .62 : .24);
    if (w < .037 && q.z > .0 && q.z < .040){
      // One tenth of the groove is one answer.
      float cut = smoothstep(.012, .026, mark), core = 1. - .55 * pow(w / .037, 2.);
      c = on ? mix(metal * .05, light * core * 1.15, cut) : mix(metal * .10, vec3(.006, .007, .010), cut);
    }
  } else {
    c = metal * (sky(r, sun) * 1.05 + .10 + .85 * lit) + light * edge * .35;
  }
  c /= 1. + max(max(c.r, c.g), c.b) * .22;
  gl_FragColor = vec4(pow(clamp(c, 0., 1.), vec3(.4545)), 1.);
}`

// Gold for LR and moonlit silver for RC: the two metals already in the scene.
const finish = {
  lr: { side: 1, metal: [1, 0.60, 0.25], light: [1, 0.62, 0.24] },
  rc: { side: -1, metal: [0.72, 0.80, 0.93], light: [0.62, 0.77, 1] },
}
const parts = [['off', 288], ['lit', 288], ['bead', 48]]

const browser = await chromium.launch()
const page = await browser.newPage()
const images = await page.evaluate(({ fragment, finish, parts }) => {
  const smooth = 4, surface = document.createElement('canvas')
  const gl = surface.getContext('webgl', { antialias: false, preserveDrawingBuffer: true })
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
  }
  gl.bindAttribLocation(program, 0, 'p'); gl.linkProgram(program); gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const at = name => gl.getUniformLocation(program, name)
  return Object.entries(finish).flatMap(([area, { side, metal, light }]) => parts.map(([name, size], part) => {
    surface.width = surface.height = size * smooth
    gl.viewport(0, 0, surface.width, surface.height)
    gl.uniform1f(at('size'), surface.width); gl.uniform1f(at('side'), side); gl.uniform1f(at('part'), part)
    gl.uniform3fv(at('metal'), metal); gl.uniform3fv(at('light'), light)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    // Halve twice: each step averages four pixels into one.
    let from = surface
    for (let s = size * smooth / 2; s >= size; s /= 2) {
      const to = document.createElement('canvas'); to.width = to.height = s
      to.getContext('2d').drawImage(from, 0, 0, s, s); from = to
    }
    return [`${area}-${name}.webp`, from.toDataURL('image/webp', .86).split(',')[1]]
  }))
}, { fragment, finish, parts })
await browser.close()
for (const [name, data] of images) {
  const bytes = Buffer.from(data, 'base64')
  writeFileSync(fileURLToPath(new URL(`../../src/components/student693/assets/dials/${name}`, import.meta.url)), bytes)
  console.log(name, (bytes.length / 1024).toFixed(1) + ' KB')
}
