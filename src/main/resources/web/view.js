// Draws a land in 3D with the triangles that the classes of the client made of it. See Triangles.java for their format.
import { binary, LEVELS, STEPS } from './land.js';
import { Lamps } from './lamps.js';

const CHUNK = 16, CORNER = 24, SIZE = 128, IDS = 64, SHADE = CHUNK * 16 + 2;
export const GROUND = 0, OBJECTS = 1, BED = 2, MOVING = 3;
const SOLID = 0, FADED = 1, CLEAR = 2;

const VERTEX = `#version 300 es
layout(location=0) in vec3 at; layout(location=1) in uint texture0; layout(location=2) in vec4 normal; layout(location=3) in vec4 colour;
layout(location=4) in vec2 uv; layout(location=5) in uint number;
uniform mat4 camera; uniform vec3 offset; uniform vec2 turn; uniform float grow; uniform uint own; uniform int wet;
uniform vec3 sunDirection, sunColour, lights; uniform bool lamps; uniform highp sampler2D shining; uniform highp usampler2D lit; uniform uvec4 near; uniform bool alone; uniform int lamp; uniform highp usampler2D marks; uniform bool hides;
uniform sampler2D info; uniform vec3 eye, shine;
invariant gl_Position;
out vec3 vLit; out vec4 vWay;
out vec4 vColour; out vec2 vUv; out vec3 vAt; out float vSunk; flat out uint vTexture; flat out uint vNumber;
void main() {
  vec3 p = at * grow / 512.0, n = normal.xyz * 127.0 / 63.0; vSunk = normal.w;
  p.xz = vec2(p.x * turn.x + p.z * turn.y, p.z * turn.x - p.x * turn.y); n.xz = vec2(n.x * turn.x + n.z * turn.y, n.z * turn.x - n.x * turn.y);
  p += offset; vAt = p; vColour = colour; vUv = uv; vTexture = texture0; vNumber = own != 0u ? own : number;
  gl_Position = camera * vec4(p.x, p.y, -p.z, 1.0);
  if (hides && vNumber != 0u && (texelFetch(marks, ivec2(int(vNumber) & 2047, int(vNumber) >> 11), 0).r & 2u) != 0u) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (wet == 3) gl_Position.z = gl_Position.w * 0.999999; // behind everything
  if (lamp >= 0) { // what one lamp does to the ground, see GlGroundLight
    vec4 l = texelFetch(shining, ivec2(lamp % 256 * 2, lamp / 256), 0), c = texelFetch(shining, ivec2(lamp % 256 * 2 + 1, lamp / 256), 0);
    vec3 d = l.xyz - p; float far = length(d) / l.w;
    vLit = c.rgb * c.a * min(1.0, 2.0 * max(0.0, 1.0 - far * far) * max(0.0, dot(normalize(vec3(n.x * 4.0, n.y, n.z * 4.0)), normalize(d))));
    return;
  }
  // How its texture is drawn, see TextureEffectManager
  int kind = 0, more = 0;
  if (texture0 != 65535u && wet != 1) { vec4 i = texelFetch(info, ivec2(int(texture0) & 63, int(texture0) >> 6), 0); if (i.x >= 0.0) { kind = int(i.w) & 255; more = int(i.w) >> 8; } }
  // Where it looks for what it mirrors, and how much it looks to where the shine comes from
  vec3 to = normalize(p - eye), from = to - 2.0 * n * dot(n, to); vWay = kind == 7 ? vec4(from.x, -from.y, from.z, 0.0) : vec4(n, dot(n, shine));
  // Each corner is lit, and what is too bright is lost there, as on a graphics card of the time. See GlToolkit.updatePointLights.
  float s = dot(n, sunDirection); vec3 light = sunColour * (lights.x + lights.y * max(s, 0.0) - lights.z * max(-s, 0.0));
  if (kind == 6) light = vec3(1.0); // UnlitEffect
  else if (kind == 2) light = (more & 64) == 0 ? sunColour * lights.x : vec3(1.0); // TurbulentWaterEffect
  else if (lamps) {
    uvec4 some = alone ? near : texelFetch(lit, ivec2(int(vNumber) & 2047, int(vNumber) >> 11), 0);
    for (int i = 0; i < 4; i++) {
      if (some[i] == 0u) break;
      int one = int(some[i]) - 1; vec4 l = texelFetch(shining, ivec2(one % 256 * 2, one / 256), 0), c = texelFetch(shining, ivec2(one % 256 * 2 + 1, one / 256), 0);
      vec3 d = l.xyz - p; float far = max(dot(d, d), 1e-6);
      light += c.rgb * c.a * l.w * l.w / far * max(0.0, dot(n, d) / sqrt(far));
    }
  }
  vLit = clamp(colour.rgb * light, 0.0, 1.0);
}`;
const SURFACE = `
precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler3D; precision highp usampler2D;
in vec4 vColour; in vec2 vUv; in vec3 vAt; flat in uint vTexture; flat in uint vNumber;
uniform sampler2DArray pictures; uniform sampler2D info; uniform float time;
vec4 surface(vec3 lit, out int kind, out int strength, out float gloss) {
  vec4 c = vec4(lit, vColour.a); kind = 0; strength = 0; gloss = 0.0;
  if (vTexture != 65535u) {
    vec4 i = texelFetch(info, ivec2(int(vTexture) & 63, int(vTexture) >> 6), 0);
    if (i.x >= 0.0) {
      kind = int(i.w) & 255; strength = int(i.w) >> 8; vec2 at = vUv + i.yz * time;
      // It wavers in 5 seconds over 16 tiles. The client rolls numbers for that, here they are waves.
      if (kind == 2) { vec2 p = 6.2832 * (vec2(vAt.x + vAt.z, vAt.z - vAt.x) / 16.0 + time / 5000.0); at += ((strength & 3) == 3 ? 0.1 : (strength & 3) == 2 ? 0.05 : 0.025) * 0.13 * (sin(p * 3.0) + sin(p * 5.0 + 1.0) + sin(p * 8.0 + 2.0)); }
      vec4 dot0 = texture(pictures, vec3(at, i.x));
      c.rgb = (strength & 256) != 0 ? min(c.rgb + dot0.rgb, 1.0) : c.rgb * dot0.rgb; c.a *= dot0.a;
      if (kind == 1 || kind == 7) { gloss = c.a; c.a = vColour.a; }
    }
  }
  return c;
}`;
const FRAGMENT = `#version 300 es
${SURFACE}
uniform vec3 fogColour; uniform vec2 fog; uniform vec3 eye;
in float vSunk; in vec3 vLit; in vec4 vWay; uniform sampler3D ripples; uniform samplerCube mirror; uniform bool mirrors; uniform int wet; uniform uint hover; uniform bool marked; uniform usampler2D marks; uniform vec4 tint; uniform float cut, see;
uniform sampler2DArray shadows; uniform int shadow; uniform bool over; uniform vec3 offset;
out vec4 result;
void main() {
  int kind, strength; float gloss; vec4 c = surface(vLit, kind, strength, gloss);
  // The water of the client with OpenGL: the bed takes on the colour of the water, and on top there are only ripples, see UnderwaterEffect, FixedFunctionWaterEffect and TurbulentWaterEffect
  vec3 deep = vec3(uvec3(vNumber >> 16, vNumber >> 8, vNumber) & 255u) / 255.0;
  if (wet == 1) c.rgb = mix(c.rgb, deep, clamp((vSunk - 0.25) * 2.0, 0.0, 1.0));
  else if (wet == 3) c = vec4(deep, kind == 4 || kind == 8 || kind == 9 ? 1.0 : 0.0);
  else if (kind == 2) { if ((strength & 128) == 0) c = vec4(c.rgb + texture(ripples, vec3(vUv * 0.125, 0.0)).r, 1.0); } // only some of it has ripples
  else if (kind == 1) c.rgb = min(c.rgb, 1.0) + gloss * 0.498 * pow(max(vWay.w / max(length(vWay.xyz), 1e-4), 0.0), (strength & 3) == 1 ? 96.0 : (strength & 3) == 2 ? 36.0 : 12.0); // NormalMapSpecularEffect
  else if (kind == 7) { if (mirrors) c.rgb = mix(c.rgb, texture(mirror, vWay.xyz).rgb, gloss); } // ReflectionMapEffect
  else if (kind == 5) { // FlowingWaterEffect
    float k = (strength & 64) == 0 ? 0.25 : 0.5, flow = texture(ripples, vec3(((strength & 128) != 0 ? vAt.x : vAt.z) * k, -vAt.y * k - fract(time * 0.0005 * float((strength & 3) + 1)), fract(time * 0.0005 * float((strength >> 3 & 3) + 1)))).g;
    c.rgb *= flow; if (vColour.a < 0.99) c.a *= flow;
  } else if (kind == 4 || kind == 8 || kind == 9) {
    float ripple = texture(ripples, vec3(vUv * (wet == 2 ? 0.25 : 0.125), (strength & 1) == 1 ? time / 4000.0 : 0.0)).r;
    c = wet == 2 ? vec4(clamp((vLit + ripple) * 2.0, 0.0, 1.0), ripple * vColour.a) : vec4(c.rgb + ripple, c.a);
  }
  // The hard shadows of the sun, black over the ground and the water on it. See GlShadowMap and SunShadows.
  if (shadow >= 0 && wet != 1 && wet != 3) {
    float dark = texture(shadows, vec3(((vAt.xz - offset.xz) * 16.0 + 1.0) / 258.0, float(shadow))).r;
    if (over) { float a = 1.0 - (1.0 - c.a) * (1.0 - dark); c = vec4(c.rgb * c.a * (1.0 - dark) / max(a, 1e-4), a); } // what is seen through it gets darker too
    else c.rgb *= 1.0 - dark;
  }
  if (c.a < cut) discard;
  if (marked && wet == 0 && vNumber != 0u && texelFetch(marks, ivec2(int(vNumber) & 2047, int(vNumber) >> 11), 0).r == 1u) c.rgb = mix(c.rgb, vec3(1.0, 0.72, 0.2), 0.45);
  if (hover != 0u && wet == 0 && vNumber == hover) c.rgb = c.rgb * 1.15 + vec3(0.10, 0.09, 0.05);
  c.rgb = mix(c.rgb, tint.rgb, tint.a);
  if (fog.y > 0.0) c.rgb = mix(c.rgb, fogColour, clamp((distance(eye, vAt) - fog.x) / fog.y, 0.0, 1.0));
  result = vec4(c.rgb, c.a * see);
}`;
// The ground in the light of one lamp. It makes what is there that much brighter.
const LAMP = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
in vec3 vLit; in vec3 vAt; uniform usampler2D tiles; uniform ivec4 box; uniform vec2 fog; uniform vec3 eye; out vec4 result;
void main() {
  ivec2 at = ivec2(floor(vAt.xz)) - box.xy; if (at.x < 0 || at.y < 0 || at.x >= box.z || at.y >= box.z) discard;
  int i = box.w + at.y * box.z + at.x; uint how = texelFetch(tiles, ivec2(i & 2047, i >> 11), 0).r; vec2 f = fract(vAt.xz);
  if (how == 0u || how == 2u && f.y > f.x || how == 4u && f.x > f.y || how == 3u && f.x + f.y > 1.0 || how == 5u && f.x + f.y < 1.0) discard;
  result = vec4(vLit * (fog.y > 0.0 ? 1.0 - clamp((distance(eye, vAt) - fog.x) / fog.y, 0.0, 1.0) : 1.0), 0.0);
}`;
const NUMBERS = `#version 300 es
${SURFACE}
uniform bool counts; out uvec4 result;
void main() { int k, s; float g; if (surface(vec3(1.0), k, s, g).a < 0.3) discard; result = uvec4(counts ? vNumber : 0u, 0u, 0u, 1u); }`;
// The lines and the colours on top of the ground. It has two triangles for each tile, made of the heights alone.
const SHEET_VERTEX = `#version 300 es
precision highp float; precision highp int;
uniform highp sampler2D heights; uniform mat4 camera; uniform ivec2 extent; uniform float lift;
out vec2 tile; out float high;
float tall(ivec2 p) { return texelFetch(heights, min(p, extent - 1).yx, 0).r; }
void main() {
  int t = gl_VertexID / 6, c = gl_VertexID % 6; ivec2 at = ivec2(t / extent.y, t % extent.y);
  // The client cuts a tile between the two corners that are closer in height
  bool other = abs(tall(at) - tall(at + 1)) >= abs(tall(at + ivec2(1, 0)) - tall(at + ivec2(0, 1)));
  ivec2 o = other ? c == 0 ? ivec2(0) : c == 1 || c == 3 ? ivec2(1, 0) : c == 4 ? ivec2(1) : ivec2(0, 1) : c == 0 || c == 3 ? ivec2(0) : c == 1 ? ivec2(1, 0) : c == 2 || c == 4 ? ivec2(1) : ivec2(0, 1);
  ivec2 p = at + o; float h = tall(p) + lift; tile = vec2(p); high = h - lift;
  gl_Position = camera * vec4(float(p.x), h, -float(p.y), 1.0);
}`;
const SHEET_FRAGMENT = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
in vec2 tile; in float high; uniform bool walls; uniform vec3 tall; uniform usampler2D states; uniform float grid; uniform bool walk; uniform vec4 brush, area; uniform vec3 brushColour; uniform bool square;
out vec4 result;
float line(vec2 p, float every) { vec2 q = p / every, w = fwidth(q); vec2 g = abs(fract(q - 0.5) - 0.5) / max(w, 1e-5); return (1.0 - min(min(g.x, g.y), 1.0)) * (1.0 - clamp(max(w.x, w.y) * 2.5, 0.0, 1.0)); }
vec3 ramp(float t) {
  const vec3 c[6] = vec3[6](vec3(0.16, 0.26, 0.62), vec3(0.13, 0.58, 0.72), vec3(0.28, 0.68, 0.32), vec3(0.93, 0.83, 0.30), vec3(0.86, 0.36, 0.18), vec3(0.98, 0.95, 0.93));
  t = clamp(t, 0.0, 1.0) * 5.0; int i = min(int(t), 4); return mix(c[i], c[i + 1], t - float(i));
}
void over(inout vec4 a, vec3 c, float k) { a = vec4(mix(a.rgb, c, k / max(k + a.a * (1.0 - k), 1e-4)), k + a.a * (1.0 - k)); }
void main() {
  uvec4 s = texelFetch(states, ivec2(tile).yx, 0); vec2 f = fract(tile); vec4 c = vec4(0.0);
  if (tall.x > 0.0) { over(c, ramp((high - tall.y) / max(tall.z - tall.y, 0.5)), 0.72); float w = fwidth(high); over(c, vec3(0.0), (1.0 - min(abs(fract(high - 0.5) - 0.5) / max(w, 1e-5), 1.0)) * 0.55 * (1.0 - clamp(w * 2.0, 0.0, 1.0))); }
  float e = max(0.09, fwidth(tile.x) * 1.7); bool wall = (s.r & 2u) != 0u && f.x < e || (s.r & 4u) != 0u && f.y > 1.0 - e || (s.r & 8u) != 0u && f.x > 1.0 - e || (s.r & 16u) != 0u && f.y < e || (s.r & 32u) != 0u && abs(f.x - f.y) < e * 0.8 || (s.r & 64u) != 0u && abs(f.x + f.y - 1.0) < e * 0.8;
  if (walls && wall) over(c, vec3(1.0, 0.97, 0.88), 0.95);
  if (walk) {
    if ((s.r & 1u) != 0u) over(c, vec3(0.95, 0.25, 0.2), 0.42);
    if ((s.g & 2u) != 0u) over(c, vec3(0.25, 0.55, 1.0), 0.45);
    if ((s.g & 4u) != 0u) over(c, vec3(0.75, 0.4, 1.0), 0.35);
    if (wall) over(c, vec3(1.0, 0.35, 0.2), 0.95);
  }
  if (grid > 0.0) { over(c, vec3(0.0), line(tile, 1.0) * 0.30 * grid); over(c, vec3(1.0), line(tile, 16.0) * 0.30 * grid); over(c, vec3(1.0, 0.75, 0.25), line(tile, 64.0) * 0.8 * grid); }
  if (area.z > 0.0) {
    vec2 a = tile - area.xy, b = area.xy + area.zw - tile; float m = min(min(a.x, a.y), min(b.x, b.y)), w = fwidth(tile.x) + fwidth(tile.y);
    if (m >= 0.0) over(c, brushColour, m < max(0.07, w) ? 0.95 : 0.16);
  }
  if (brush.z > 0.0) {
    vec2 d = tile - brush.xy; float r = square ? max(abs(d.x), abs(d.y)) : length(d), w = max(fwidth(r), 1e-4), inner = brush.z * brush.w;
    over(c, brushColour, (1.0 - smoothstep(inner, brush.z + 0.001, r)) * 0.18 + (1.0 - smoothstep(0.0, 2.0 * w, abs(r - brush.z))) * 0.95);
  }
  if (c.a < 0.004) discard; result = c;
}`;

// What the client does to the finished picture when bloom is on, see GlBloomFilter: what is brighter than the threshold glows
const WHOLE_VERTEX = `#version 300 es
out vec2 at;
void main() { at = vec2(float(gl_VertexID & 1) * 2.0, float(gl_VertexID >> 1) * 2.0); gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0); }`;
const BRIGHT_FRAGMENT = `#version 300 es
precision highp float; in vec2 at; uniform sampler2D scene; uniform float threshold; out vec4 result;
void main() { vec4 c = texture(scene, at); result = c * step(threshold, dot(vec3(0.2126, 0.7152, 0.0722), c.rgb)); }`;
const SOFTEN_FRAGMENT = `#version 300 es
precision highp float; in vec2 at; uniform sampler2D scene; uniform vec2 along; out vec4 result;
const float share[9] = float[9](0.091396265, 0.088584304, 0.08065692, 0.068989515, 0.055434637, 0.04184426, 0.029672023, 0.019765828, 0.012369139);
void main() { result = texture(scene, at) * share[0]; for (int i = 1; i < 9; i++) result += (texture(scene, at + along * float(i)) + texture(scene, at - along * float(i))) * share[i]; }`;
const FINISH_FRAGMENT = `#version 300 es
precision highp float; in vec2 at; uniform sampler2D scene, glow; uniform float strength, white; out vec4 result;
void main() {
  vec4 c = texture(scene, at); float before = 0.99 * dot(vec3(0.2126, 0.7152, 0.0722), c.rgb) + 0.01, after = before * (1.0 + before / max(white, 0.01)) / (before + 1.0);
  result = vec4(c.rgb * (after / before) + texture(glow, at).rgb * strength, 1.0);
}`;

export const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function look(eye, to) { const z = norm(eye.map((v, i) => v - to[i])), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]); }
/** The shine of things comes from behind the one who looks, and 22.5 degrees from above */
function shine(eye, to) { const z = norm(eye.map((v, i) => v - to[i])), x = norm(cross([0, 1, 0], z)), y = cross(z, x), a = Math.PI / 8; return y.map((v, i) => v * Math.sin(a) + z[i] * Math.cos(a)); }
function lens(fov, ratio, near, far) { const f = 1 / Math.tan(fov / 2); return new Float32Array([f / ratio, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]); }
function flat(half, near, far) { return new Float32Array([1 / half, 0, 0, 0, 0, 1 / half, 0, 0, 0, 0, 2 / (near - far), 0, 0, 0, (far + near) / (near - far), 1]); }

export const SKY = { sunColour: 0xffffff, ambient: 1.1523438, sun: 0.69921875, shade: 1.2, sunX: -50, sunY: -60, sunZ: -50, fogColour: 13156520, fogRange: 0, bloomThreshold: 1, bloomStrength: 0.25, bloomWhite: 1 };
const FAR_AWAY = 52, FOV = 0.8, MOVES_WITHIN = 90;

/** What sort of object a shape is, for showing and hiding */
export const sort = shape => shape < 4 || shape === 9 ? 'walls' : shape < 9 ? 'deco' : shape < 12 ? 'things' : shape < 22 ? 'roofs' : 'plants';

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance', alpha: false });
    if (!gl) throw new Error('This computer cannot show 3D in the browser');
    this.shapes = this.program(VERTEX, FRAGMENT);
    this.numbers = this.program(VERTEX, NUMBERS); this.lamp = this.program(VERTEX, LAMP);
    this.sheet = this.program(SHEET_VERTEX, SHEET_FRAGMENT);
    this.empty = gl.createVertexArray();
    this.textures = new Map(); this.layers = 0; this.room = 0;
    this.ripples = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, this.ripples);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, 1, 1, 1, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array([0, 255]));
    binary('ripples').then(data => { gl.bindTexture(gl.TEXTURE_3D, this.ripples); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, 128, 128, 16, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(data)); }).catch(() => {});
    this.mirror = gl.createTexture();
    binary('mirror').then(data => {
      const size = Math.sqrt(data.byteLength / 18); if (!size) return;
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.mirror); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      for (let i = 0; i < 6; i++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGB8, size, size, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(data, i * size * size * 3, size * size * 3));
      gl.generateMipmap(gl.TEXTURE_CUBE_MAP); this.mirrors = true;
    }).catch(() => {});
    this.info = new Float32Array(IDS * IDS * 4).fill(-1);
    this.infoTexture = this.data(gl.RGBA32F, IDS, IDS, gl.RGBA, gl.FLOAT, this.info);
    this.grow(256);
    this.marks = new Uint8Array(2048); this.marksTexture = this.data(gl.R8UI, 2048, 1, gl.RED_INTEGER, gl.UNSIGNED_BYTE, this.marks);
    this.pickBuffer = null; this.bloom = true;
    this.bright = this.program(WHOLE_VERTEX, BRIGHT_FRAGMENT); this.soften = this.program(WHOLE_VERTEX, SOFTEN_FRAGMENT); this.finish = this.program(WHOLE_VERTEX, FINISH_FRAGMENT);
    this.camera = { x: 32, y: 32, h: 0, yaw: 0.5, pitch: 0.75, far: 45 };
    this.sky = SKY; this.fog = false; this.moves = true; this.motions = new Map(); this.level = 0; this.above = false; this.grid = 0.6; this.walk = false;
    this.hover = 0; this.brush = null; this.area = null; this.colour = [1, 0.75, 0.25];
    this.asking = 0; this.waiting = []; this.models = new Map(); this.stand = []; this.ghosts = [];
    this.chunks = new Map(); this.land = null; this.busy = 0;
    this.started = performance.now(); this.hideKinds = new Set(); this.hidden = new Set();
    this.mode = 'space'; this.single = false; this.lock = null; this.tall = false; this.camera.wide = 70;
    this.epoch = 0; this.lamps = new Lamps(this);
  }
  /** The number of an object as the graphics card has it. Those of the world are too large for it. */
  near(n) { const { dense } = this.land || {}; return dense ? dense.get(n) ?? 0 : n; }

  program(vertex, fragment) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  data(inner, w, h, format, type, pixels) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, pixels);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  // ---------------------------------------------------------------------------------------------------------------- textures

  grow(room) {
    const gl = this.gl;
    if (this.pictures) gl.deleteTexture(this.pictures);
    this.room = room; this.pictures = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.pictures);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 8, gl.RGBA8, SIZE, SIZE, room);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    for (const t of this.textures.values()) if (t.dots) this.upload(t);
  }
  upload(t) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.pictures); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, t.layer, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, t.dots); this.blur = true; }

  /** Fetches a texture the first time it is needed */
  texture(id) {
    let t = this.textures.get(id);
    if (!t) this.textures.set(id, t = { ready: binary('texture?id=' + id).then(data => {
      const [size, u, v, effect] = new Int32Array(data, 0, 4), from = new Uint8Array(data, 16);
      let dots = from;
      if (size !== SIZE) { dots = new Uint8Array(SIZE * SIZE * 4); for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) for (let c = 0; c < 4; c++) dots[(y * SIZE + x) * 4 + c] = from[((y >> 1) * size + (x >> 1)) * 4 + c]; }
      t.dots = dots; t.layer = this.layers++;
      if (t.layer >= this.room) this.grow(this.room * 2); else this.upload(t);
      this.info.set([t.layer, u / (size * 50), v / (size * 50), effect], id * 4);
      const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.infoTexture); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, IDS, IDS, gl.RGBA, gl.FLOAT, this.info);
    }).catch(() => {}) });
    return t.ready;
  }

  // ---------------------------------------------------------------------------------------------------------------- triangles

  mesh(data) {
    const gl = this.gl, d = new DataView(data), corners = d.getUint32(0, true), numbers = d.getUint32(4, true), count = d.getUint32(8, true), parts = [];
    for (let i = 0; i < count; i++) { const o = 12 + i * 12; parts.push({ level: d.getUint8(o), kind: d.getUint8(o + 1), pass: d.getUint8(o + 2), first: d.getUint32(o + 4, true), count: d.getUint32(o + 8, true) }); }
    const from = 12 + count * 12, short = new Int16Array(data, from, corners * 12);
    const used = new Set(), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < corners; i++) { for (let k = 0; k < 3; k++) { const v = short[i * 12 + k] / 512; if (v < low[k]) low[k] = v; if (v > high[k]) high[k] = v; } used.add(short[i * 12 + 3] & 0xffff); }
    used.delete(65535);
    const movers = [], end = from + corners * CORNER + numbers * 4;
    for (let i = 0, n = d.getUint32(end, true); i < n; i++) { const [number, x, h, y, level, id, shape, rot] = new Int32Array(data, end + 4 + i * 32, 8); movers.push({ number, x: x / 512, h: h / 512, y: y / 512, level, id, shape, rot }); }
    const at = end + 4 + d.getUint32(end, true) * 32, shaded = d.getUint32(at, true), shadows = shaded ? { levels: [], t: gl.createTexture() } : null;
    if (shaded) {
      const dots = new Uint8Array(SHADE * SHADE * shaded);
      for (let i = 0, o = at + 4; i < shaded; i++, o += 4 + SHADE * SHADE) { shadows.levels[d.getUint32(o, true)] = i; dots.set(new Uint8Array(data, o + 4, SHADE * SHADE), i * SHADE * SHADE); }
      gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D_ARRAY, shadows.t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, SHADE, SHADE, shaded, 0, gl.RED, gl.UNSIGNED_BYTE, dots);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
      gl.activeTexture(gl.TEXTURE0);
    }
    const m = { shadows, parts, low, high, corners, movers, textures: Promise.all([...used].map(id => this.texture(id))), vao: gl.createVertexArray(), a: gl.createBuffer(), b: gl.createBuffer() };
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.a); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(data, from, corners * CORNER), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(data, from + corners * CORNER, numbers * 4), gl.STATIC_DRAW);
    for (let i = 0; i < 6; i++) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 3, gl.SHORT, false, CORNER, 0); gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_SHORT, CORNER, 6); gl.vertexAttribPointer(2, 4, gl.BYTE, true, CORNER, 8);
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, CORNER, 12); gl.vertexAttribPointer(4, 2, gl.HALF_FLOAT, false, CORNER, 16); gl.vertexAttribIPointer(5, 1, gl.UNSIGNED_INT, CORNER, 20);
    gl.bindVertexArray(null);
    return m;
  }
  free(m) { if (m) { const gl = this.gl; gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.a); gl.deleteBuffer(m.b); if (m.shadows) gl.deleteTexture(m.shadows.t); } }

  /** The browser asks for six things at once. Models leave some of that for what matters more: the land, and what is changed. */
  async queue(task) {
    if (this.asking >= 3) await new Promise(go => this.waiting.push(go)); else this.asking++;
    try { return await task(); } finally { const next = this.waiting.shift(); if (next) next(); else this.asking--; }
  }
  /** An object or an NPC on its own. It is not there at once. */
  model(kind, id, shape = 10, rot = 0) {
    const key = kind + id + '/' + shape + '/' + rot;
    let m = this.models.get(key);
    if (!m) {
      this.models.set(key, m = { mesh: null });
      m.ready = this.queue(() => binary(kind === 'npc' ? 'npc?id=' + id : `object?id=${id}&shape=${shape}&rotation=${rot}`)).then(async data => { const mesh = this.mesh(data); await mesh.textures; m.mesh = mesh; return mesh; }).catch(() => null);
    }
    return m;
  }

  // ---------------------------------------------------------------------------------------------------------------- what moves

  /** All the poses of an animation of the game, or null as long as they are not there. There are none for what does not move. */
  motion(path) {
    let m = this.motions.get(path);
    if (!m) {
      this.motions.set(path, m = { poses: null, used: 0 });
      this.queue(() => binary('poses?' + path)).then(async data => {
        const [count, step, cycles, random] = new Int32Array(data, 0, 4), poses = [];
        for (let i = 0, at = 16; i < count; i++) { const size = new Int32Array(data, at, 1)[0]; poses.push(this.mesh(data.slice(at + 4, at + 4 + size))); at += 4 + size; }
        await Promise.all(poses.map(p => p.textures)); Object.assign(m, { step, cycles, random, poses });
      }).catch(() => setTimeout(() => this.motions.delete(path), 5000));
    }
    m.used = performance.now();
    return m.poses ? m : null;
  }
  /** The pose after so many milliseconds. What does not begin together is told apart by its number. */
  pose(m, time, number) { return m.poses[Math.min(m.poses.length - 1, Math.floor((time / 20 + (m.random ? number * 7919 : 0)) % m.cycles / m.step))]; }
  /** Lets go of animations that were not seen for a while */
  still() { if (this.motions.size > 150) for (const [path, m] of this.motions) if (m.poses && performance.now() - m.used > 20000) { m.poses.forEach(p => this.free(p)); this.motions.delete(path); } }

  // ---------------------------------------------------------------------------------------------------------------- the land

  /** @param from the id that the program knows it by, and its first piece in the world */
  show(land, id, chunkX = 0, chunkY = 0) {
    for (const c of this.chunks.values()) this.free(c.mesh);
    this.epoch++; this.land = land; this.id = id; this.from = [chunkX, chunkY]; this.chunks = new Map(); this.hover = 0;
    if (!land) return;
    if (id === 'world') { land.order = [0, ...land.objects.keys()]; land.dense = new Map(land.order.map((n, i) => [n, i])); }
    for (let x = 0; x < land.w / CHUNK; x++) for (let y = 0; y < land.l / CHUNK; y++) this.chunks.set(x + ',' + y, { x, y, old: true, mesh: null, loading: false });
    const gl = this.gl;
    for (const t of [this.heights, this.states]) if (t) gl.deleteTexture(t);
    this.heights = this.data(gl.R32F, land.l, land.w, gl.RED, gl.FLOAT, null);
    this.states = this.data(gl.RGBA8UI, land.l, land.w, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, null);
    this.sheetOld = true; this.marksOld = true;
    this.setMarks([]);
  }
  /**
   * Goes on with the same land after it became larger or smaller, with everything that far to the east and north now. What was made of it stays, but
   * for what lies at the new edge: hills, floors and shadows go over it.
   *
   * @param side the one that changed
   * @param all whether all of it looks different, since it has another place in the world
   */
  resized(land, dx, dy, side, all) {
    const w = Math.min(this.land.w, land.w), l = Math.min(this.land.l, land.l), kept = new Map();
    const from = c => ({ west: c.x * CHUNK - Math.max(dx, 0), east: w - (c.x + 1) * CHUNK, south: c.y * CHUNK - Math.max(dy, 0), north: l - (c.y + 1) * CHUNK })[side];
    for (const c of this.chunks.values()) {
      const x = c.x + dx / CHUNK, y = c.y + dy / CHUNK;
      if (c.mesh && x >= 0 && y >= 0 && x * CHUNK < land.w && y * CHUNK < land.l) { kept.set(x + ',' + y, { mesh: c.mesh, old: c.old || c.loading }); c.mesh = null; }
    }
    this.show(land, this.id);
    for (const [key, { mesh, old }] of kept) { const c = this.chunks.get(key); c.mesh = mesh; c.old = old || all || from(c) < 32; }
  }
  /** Puts the land aside with everything that was made of it, to look at another one */
  park() {
    const k = { land: this.land, id: this.id, from: this.from, chunks: this.chunks, heights: this.heights, states: this.states, camera: { ...this.camera }, level: this.level, stand: this.stand };
    this.epoch++; this.land = null; this.chunks = new Map(); this.heights = this.states = null; this.stand = []; this.hover = 0;
    return k;
  }
  unpark(k) { this.show(null); for (const t of [this.heights, this.states]) if (t) this.gl.deleteTexture(t); Object.assign(this, k); this.sheetOld = this.marksOld = true; }
  change(list) { for (const [x, y] of list) { const c = this.chunks.get(x + ',' + y); if (c) c.old = true; } }
  get left() { let n = 0; for (const c of this.chunks.values()) if (c.old || c.loading) n++; return n; }

  fetchChunks() {
    while (this.busy < 4) {
      let best = null, least = Infinity;
      for (const c of this.chunks.values()) if (c.old && !c.loading) { const d = Math.hypot(c.x * CHUNK + 8 - this.camera.x, c.y * CHUNK + 8 - this.camera.y) - (c.mesh ? 1000 : 0); if (d < least) { least = d; best = c; } }
      if (!best) return;
      const c = best, epoch = this.epoch;
      c.old = false; c.loading = true; this.busy++;
      binary(`chunk?id=${this.id}&x=${c.x + this.from[0]}&y=${c.y + this.from[1]}`).then(data => {
        if (epoch !== this.epoch) { c.old = true; return; }
        if (this.land.dense) this.renumber(data);
        this.free(c.mesh); c.mesh = this.mesh(data);
      }).catch(async () => { await new Promise(done => setTimeout(done, 800)); c.old = true; }).finally(() => { c.loading = false; this.busy--; });
    }
  }

  /** Gives the objects in a piece of the world numbers that are small enough */
  renumber(data) {
    const d = new DataView(data), corners = d.getUint32(0, true), numbers = d.getUint32(4, true), count = d.getUint32(8, true), from = 12 + count * 12, order = new Uint32Array(data, from + corners * CORNER, numbers), own = new Uint32Array(data, from, corners * CORNER / 4), done = new Uint8Array(corners);
    for (let i = 0; i < count; i++) if (d.getUint8(12 + i * 12 + 1) & 1) for (let k = d.getUint32(16 + i * 12, true), end = k + d.getUint32(20 + i * 12, true); k < end; k++) { const c = order[k]; if (!done[c]) { done[c] = 1; own[c * 6 + 5] = this.near(own[c * 6 + 5]); } }
    const movers = new Uint32Array(data, from + corners * CORNER + numbers * 4); for (let i = 0; i < movers[0]; i++) movers[1 + i * 8] = this.near(movers[1 + i * 8]);
  }

  /** Which objects are chosen */
  setMarks(numbers) { this.chosen = numbers; this.paintMarks(); }
  /** Writes down for the graphics card which objects are chosen, and which ones are not to be seen */
  paintMarks() {
    const gl = this.gl, numbers = (this.chosen || []).map(n => this.near(n)), unseen = []; this.marksOld = false;
    if (this.hidden.size && this.land) for (const o of this.land.objects.values()) if (this.hidden.has(sort(o.shape))) unseen.push(this.near(o.n));
    this.hides = unseen.length > 0;
    this.marked = numbers.length > 0;
    const rows = Math.min(1024, (unseen.reduce((a, b) => Math.max(a, b), numbers.reduce((a, b) => Math.max(a, b), 0)) >> 11) + 1);
    this.marks = new Uint8Array(2048 * rows);
    for (const n of unseen) this.marks[n] = 2;
    for (const n of numbers) this.marks[n] = 1;
    gl.bindTexture(gl.TEXTURE_2D, this.marksTexture); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, 2048, rows, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, this.marks);
  }

  fillSheet() {
    const { land, gl, level } = this, heights = new Float32Array(land.area), states = new Uint8Array(land.area * 4), walls = (this.walk || this.mode !== 'space') && this.things ? land.walls(level, this.things, !this.walk) : null; let low = Infinity, top = -Infinity;
    for (let i = 0; i < land.area; i++) {
      let h = 0; for (let k = 0; k <= level; k++) h += land.height[k * land.area + i];
      heights[i] = h / STEPS; low = Math.min(low, heights[i]); top = Math.max(top, heights[i]); states[i * 4] = walls ? walls[i] : 0; states[i * 4 + 1] = land.flags[level * land.area + i] | (level ? 0 : land.flags[land.area + i] & 2);
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.heights); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, land.l, land.w, gl.RED, gl.FLOAT, heights);
    gl.bindTexture(gl.TEXTURE_2D, this.states); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, land.l, land.w, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, states);
    this.sheetOld = false; this.lowest = low; this.highest = top;
  }

  // ---------------------------------------------------------------------------------------------------------------- the camera

  /** The parts of the picture: the map in 3D, straight from above, or both beside each other */
  panes() {
    const w = this.canvas.clientWidth, half = Math.round(w / 2), mode = this.single ? 'space' : this.mode;
    return mode === 'both' ? [{ flat: true, left: 0, wide: half }, { flat: false, left: half, wide: w - half }] : [{ flat: mode === 'flat', left: 0, wide: w }];
  }
  /** The part that a point of the picture is in. While something is dragged it stays the one where that began. */
  paneAt(px) { const all = this.panes(); return this.lock !== null && all.find(p => p.flat === this.lock) || all.find(p => px >= p.left && px < p.left + p.wide) || all[0]; }

  place(pane = this.paneAt(this.mouse || 0)) {
    this.pane = pane; this.over = this.above && !pane.flat; this.lights = this.lamps.on && !pane.flat;
    if (pane.flat) this.fromAbove(pane); else this.inSpace(pane);
    pane.matrix = this.matrix;
    const m = this.matrix, row = i => [m[i], m[4 + i], m[8 + i], m[12 + i]], w = row(3);
    this.sides = [0, 1, 2].flatMap(i => { const r = row(i); return [w.map((v, k) => v + r[k]), w.map((v, k) => v - r[k])]; });
  }
  fromAbove(pane) {
    const c = this.camera, half = c.wide / 2, across = half * pane.wide / (this.canvas.clientHeight || 1);
    this.eye = [c.x, c.h + 90, c.y]; this.to = [c.x, c.h, c.y + 0.001];
    this.matrix = new Float32Array([1 / across, 0, 0, 0, 0, 0, -1 / 300, 0, 0, -1 / half, 0, 0, -c.x / across, -c.y / half, 0, 1]);
  }
  inSpace(pane) {
    const c = this.camera, flatness = Math.cos(c.pitch) * c.far;
    this.eye = [c.x - Math.sin(c.yaw) * flatness, c.h + Math.sin(c.pitch) * c.far, c.y - Math.cos(c.yaw) * flatness]; // x, up, north
    this.to = [c.x, c.h, c.y];
    const ratio = pane.wide / this.canvas.clientHeight || 1;
    this.matrix = mul(lens(FOV, ratio, 0.15, 900), look([this.eye[0], this.eye[1], -this.eye[2]], [c.x, c.h, -c.y]));
  }
  sees(low, high, x, y) {
    return this.sides.every(([a, b, c, d]) => a * (a > 0 ? high[0] + x : low[0] + x) + b * (b > 0 ? high[1] : low[1]) + c * (c > 0 ? -(low[2] + y) : -(high[2] + y)) + d >= 0);
  }
  /** The line from the eye through a point of the picture, which is counted from its top left in dots of the page */
  ray(px, py) {
    const c = this.camera, { left, wide } = this.pane, tall = this.canvas.clientHeight, t = Math.tan(FOV / 2), nx = ((px - left) / wide * 2 - 1) * t * wide / tall, ny = (1 - py / tall * 2) * t;
    const f = [Math.sin(c.yaw) * Math.cos(c.pitch), -Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch)], r = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    const u = [Math.sin(c.yaw) * Math.sin(c.pitch), Math.cos(c.pitch), Math.cos(c.yaw) * Math.sin(c.pitch)];
    return norm([0, 1, 2].map(i => f[i] + r[i] * nx + u[i] * ny));
  }
  /** Where that line meets the ground of the level that is worked on */
  ground(px, py, level = this.level) {
    this.place(this.paneAt(px));
    if (this.pane.flat) {
      const { camera: c, pane, canvas, land } = this, k = c.wide / canvas.clientHeight, x = c.x + (px - pane.left - pane.wide / 2) * k, y = c.y - (py - canvas.clientHeight / 2) * k;
      return { x: Math.floor(x), y: Math.floor(y), fx: x, fy: y, inside: land.has(Math.floor(x), Math.floor(y)) };
    }
    const d = this.ray(px, py), e = this.eye, land = this.land, high = t => e[1] + d[1] * t - land.high(level, e[0] + d[0] * t, e[2] + d[2] * t);
    let a = 0, step = 0.5;
    for (let t = 0; t < 700; t += step) {
      if (high(t) < 0) {
        let lo = a, hi = t;
        for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (high(m) < 0) hi = m; else lo = m; }
        const x = e[0] + d[0] * hi, y = e[2] + d[2] * hi;
        return { x: Math.floor(x), y: Math.floor(y), fx: x, fy: y, inside: land.has(Math.floor(x), Math.floor(y)) };
      }
      a = t; step = Math.max(0.25, Math.min(3, high(t) * 0.4));
      if (d[1] >= 0 && e[1] + d[1] * t > 60) return null;
    }
    return null;
  }

  // ---------------------------------------------------------------------------------------------------------------- drawing

  bind(program) {
    const gl = this.gl, u = program.u;
    gl.useProgram(program.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.pictures); gl.uniform1i(u.pictures, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.infoTexture); gl.uniform1i(u.info, 1);
    if (u.marks) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.marksTexture); gl.uniform1i(u.marks, 2); gl.uniform1i(u.marked, this.marked ? 1 : 0); gl.uniform1i(u.hides, 0); }
    if (u.ripples) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_3D, this.ripples); gl.uniform1i(u.ripples, 3); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.mirror); gl.uniform1i(u.mirror, 7); gl.uniform1i(u.mirrors, this.mirrors ? 1 : 0); }
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(u.time, performance.now() - this.started);
    gl.uniform1ui(u.own, 0); gl.uniform2f(u.turn, 1, 0); gl.uniform1f(u.grow, 1); gl.uniform1i(u.lamp, -1);
    gl.uniform1i(u.shadow, -1); gl.uniform1i(u.shadows, 8); gl.uniform1i(u.lamps, 0); gl.uniform1i(u.shining, 4); gl.uniform1i(u.lit, 5);
    return u;
  }
  /** @param eye where one looks from, @param to and where to */
  light(u, sky, eye, to) {
    const gl = this.gl, rgb = c => [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255];
    gl.uniform3fv(u.sunDirection, norm([sky.sunX, -sky.sunY, sky.sunZ])); gl.uniform3fv(u.sunColour, rgb(sky.sunColour)); gl.uniform3fv(u.fogColour, rgb(sky.fogColour));
    gl.uniform3f(u.lights, sky.ambient, sky.sun, sky.shade); gl.uniform3fv(u.eye, eye); gl.uniform3fv(u.shine, shine(eye, to));
    gl.uniform4f(u.tint, 0, 0, 0, 0); gl.uniform1f(u.see, 1); gl.uniform1ui(u.hover, this.hover < 0x80000000 ? this.near(this.hover) : this.hover);
  }

  /** Every mesh that is in sight, with where it is: the pieces of the land and the NPCs that stand on it */
  inSight() {
    const list = [], now = performance.now() - this.started;
    this.still();
    for (const c of this.chunks.values()) {
      if (!c.mesh || !this.sees(c.mesh.low, c.mesh.high, c.x * CHUNK, c.y * CHUNK)) continue;
      const x = c.x * CHUNK, y = c.y * CHUNK, far = Math.hypot(x + 8 - this.eye[0], y + 8 - this.eye[2]), movers = this.moves && far < MOVES_WITHIN ? c.mesh.movers : [];
      // All of them begin to move together, when the last poses are there
      const motions = movers.map(o => this.motion(`object=${o.id}&shape=${o.shape}&rotation=${o.rot}`)), moves = motions.length > 0 && motions.every(m => m?.poses.length);
      list.push({ mesh: c.mesh, x, y, h: 0, yaw: 0, own: 0, far, moves });
      if (moves) movers.forEach((o, i) => list.push({ mesh: this.pose(motions[i], now, o.number), x: x + o.x, y: y + o.y, h: o.h, yaw: 0, own: o.number, level: o.level, far }));
    }
    if (!this.hidden.has('people') || this.single) for (const s of this.stand) { const m = this.moves && Math.hypot(s.x - this.eye[0], s.y - this.eye[2]) < MOVES_WITHIN ? this.motion(`npc=${s.id}&stance=${s.stance ?? -1}&way=${s.way ?? 0}`) : null, mesh = m?.poses.length ? this.pose(m, s.time ?? now + (s.own & 0xffff) * 7919, 0) : this.model('npc', s.id).mesh; if (mesh && s.level <= this.level + (this.over ? 4 : 0) && this.sees([-4, mesh.low[1] + s.h, -4], [4, mesh.high[1] + s.h, 4], s.x, s.y)) list.push({ mesh, far: 0, own: 0, yaw: 0, ...s, person: true, lit: this.lamps.on ? this.lamps.around(s) : null }); }
    return list.sort((a, b) => a.far - b.far);
  }
  /** @param wet how to draw water in place of the usual way */
  draw(u, one, pass, kinds, pick, wet) {
    const gl = this.gl; let bound = false;
    for (const p of one.mesh.parts) {
      const kind = p.kind === MOVING ? OBJECTS : p.kind;
      if (p.pass !== pass || !kinds.includes(kind) || !one.person && (one.level ?? p.level) > this.level && !this.over || this.hideKinds.has(kind) && !one.person || p.kind === MOVING && one.moves) continue;
      if (!bound) { bound = true; gl.bindVertexArray(one.mesh.vao); gl.uniform3f(u.offset, one.x, one.h, one.y); gl.uniform2f(u.turn, Math.cos(one.yaw), Math.sin(one.yaw)); gl.uniform1ui(u.own, one.own); }
      if (u.alone && this.lights) { gl.uniform1i(u.lamps, kind === OBJECTS && !one.bare ? 1 : 0); if (one.person) { gl.uniform1i(u.alone, 1); if (one.lit) gl.uniform4uiv(u.near, one.lit); } else gl.uniform1i(u.alone, 0); }
      if (this.hides) gl.uniform1i(u.hides, kind === OBJECTS && !one.person ? 1 : 0);
      if (u.wet) gl.uniform1i(u.wet, wet ?? (p.kind === BED ? 1 : p.kind === GROUND && pass === CLEAR ? 2 : 0));
      if (pick) gl.uniform1i(u.counts, kind === OBJECTS ? 1 : 0);
      if (u.shadow) {
        const layer = kind === GROUND && this.shaded && !this.pane.flat ? one.mesh.shadows?.levels[p.level] ?? -1 : -1;
        if (layer >= 0) { gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D_ARRAY, one.mesh.shadows.t); gl.activeTexture(gl.TEXTURE0); }
        gl.uniform1i(u.shadow, layer); gl.uniform1i(u.over, pass === CLEAR ? 1 : 0);
      }
      gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, p.first * 4);
    }
  }

  frame() {
    const { gl, canvas } = this, ratio = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const glows = this.bloom && this.land && this.canvasFor(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, glows ? this.big.frame : null);
    const back = this.fog ? this.sky.fogColour : 0x14181d;
    gl.viewport(0, 0, w, h); gl.clearColor((back >> 16 & 255) / 255, (back >> 8 & 255) / 255, (back & 255) / 255, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!this.land) return;
    this.fetchChunks();
    if (this.blur) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.pictures); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); this.blur = false; }
    if (this.sheetOld) this.fillSheet();
    if (this.marksOld) this.paintMarks();
    this.shown = this.panes();
    for (const pane of this.shown) { this.place(pane); this.port(w, h); this.drawPane(); }
    if (glows) this.glow(w, h);
  }
  port(w, h) { const k = w / (this.canvas.clientWidth || 1); this.gl.viewport(Math.round(this.pane.left * k), 0, Math.round(this.pane.wide * k), h); }

  drawPane() {
    const { gl } = this, { flat } = this.pane, fog = this.fog && !flat;
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.depthFunc(gl.LEQUAL);
    this.lamps.update(this.eye, (performance.now() - this.started) / 20, this.moves);
    // From above everything is in the same light, or nothing could be seen in a cave
    const u = this.bind(this.shapes), all = this.inSight(), sky = flat ? SKY : this.sky;
    this.light(u, sky, this.eye, this.to); this.lamps.bind(u);
    gl.uniformMatrix4fv(u.camera, false, this.matrix);
    // From further off than players ever look, the fog is moved away as far, or nothing would be left to see
    const end = Math.max(FAR_AWAY, this.camera.far + 37), start = Math.max(1, end - (this.sky.fogRange + 256) * 4 / 512);
    gl.uniform2f(u.fog, start, fog ? end - start : 0);
    gl.disable(gl.BLEND); gl.uniform1f(u.cut, 0.4);
    for (const one of all) this.draw(u, one, SOLID, [BED, GROUND, OBJECTS]);
    gl.depthMask(false);
    // At the edge of the map one looks past the end of the bed, and sees only the colour of the water there
    for (const one of all) this.draw(u, one, CLEAR, [GROUND], false, 3);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.uniform1f(u.cut, 0.004);
    for (const one of all) this.draw(u, one, FADED, [BED, GROUND]);
    all.reverse();
    for (const one of all) this.draw(u, one, CLEAR, [BED]);
    for (const one of all) this.draw(u, one, CLEAR, [GROUND]);
    if (this.lights) { this.drawLamps(all, start, fog ? end - start : 0); gl.useProgram(this.shapes.p); }
    for (const one of all) this.draw(u, one, CLEAR, [OBJECTS]);
    this.drawSheet();
    if (this.ghosts.length) {
      const g = this.bind(this.shapes); this.light(g, sky, this.eye, this.to); gl.uniformMatrix4fv(g.camera, false, this.matrix); gl.uniform2f(g.fog, 1, 0); gl.uniform1ui(g.hover, 0); gl.uniform1i(g.marked, 0);
      gl.uniform1f(g.cut, 0.3); gl.enable(gl.BLEND); gl.depthMask(true);
      for (const s of this.ghosts) { const mesh = this.model(s.kind || 'object', s.id, s.shape, s.rot).mesh; if (mesh) { gl.uniform4fv(g.tint, s.bad ? [1, 0.2, 0.15, 0.45] : [0.45, 1, 0.6, 0.25]); gl.uniform1f(g.see, 0.8); for (const pass of [SOLID, CLEAR]) this.draw(g, { mesh, yaw: 0, own: 0, ...s, person: true, bare: true }, pass, [OBJECTS]); } }
    }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }

  /** The light of the lamps on the ground */
  drawLamps(all, start, fog) {
    const { gl, lamps } = this, u = this.bind(this.lamp); lamps.bind(u); gl.uniformMatrix4fv(u.camera, false, this.matrix); gl.uniform2f(u.fog, start, fog); gl.uniform3fv(u.eye, this.eye);
    gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE, gl.ZERO, gl.ONE);
    lamps.where.forEach((l, i) => {
      if (!l.strength || l.level > this.level && !this.over || !this.sees([0, l.h - 12, 0], [l.n, l.h + 12, l.n], l.left, l.bottom)) return;
      gl.uniform1i(u.lamp, i); gl.uniform4i(u.box, l.left, l.bottom, l.n, l.first);
      for (const one of all) if (!one.own && !one.person && one.x < l.left + l.n && one.y < l.bottom + l.n && one.x + CHUNK > l.left && one.y + CHUNK > l.bottom) for (const p of one.mesh.parts) if (p.kind === GROUND && p.pass !== FADED && p.level === l.level) {
        gl.bindVertexArray(one.mesh.vao); gl.uniform3f(u.offset, one.x, one.h, one.y); gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, p.first * 4);
      }
    });
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
  }

  /** What the picture is drawn on before the bloom */
  canvasFor(w, h) {
    const { gl } = this;
    if (this.big?.w === w && this.big.h === h) return true;
    const plain = (w, h) => { const t = this.data(gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE, null), f = gl.createFramebuffer(); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; };
    if (this.big) { const b = this.big; gl.deleteFramebuffer(b.frame); gl.deleteRenderbuffer(b.colour); gl.deleteRenderbuffer(b.depth); gl.deleteFramebuffer(b.flat.f); gl.deleteTexture(b.flat.t); }
    const some = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), b = this.big = { w, h, frame: gl.createFramebuffer(), colour: gl.createRenderbuffer(), depth: gl.createRenderbuffer(), flat: plain(w, h) };
    this.halos ||= [plain(256, 256), plain(256, 256)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, b.frame);
    gl.bindRenderbuffer(gl.RENDERBUFFER, b.colour); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, some, gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, b.colour);
    gl.bindRenderbuffer(gl.RENDERBUFFER, b.depth); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, some, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, b.depth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) this.bloom = false;
    return this.bloom;
  }
  glow(w, h) {
    const { gl, sky, big, halos: small } = this, pass = ({ p, u }, from, to, size, set) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, ...size); gl.useProgram(p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, from); gl.uniform1i(u.scene, 0); set(u); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, big.frame); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, big.flat.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.empty);
    pass(this.bright, big.flat.t, small[0].f, [256, 256], u => gl.uniform1f(u.threshold, sky.bloomThreshold ?? 1));
    pass(this.soften, small[0].t, small[1].f, [256, 256], u => gl.uniform2f(u.along, 1 / 256, 0));
    pass(this.soften, small[1].t, small[0].f, [256, 256], u => gl.uniform2f(u.along, 0, 1 / 256));
    pass(this.finish, big.flat.t, null, [w, h], u => { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, small[0].t); gl.uniform1i(u.glow, 1); gl.activeTexture(gl.TEXTURE0); gl.uniform1f(u.strength, sky.bloomStrength ?? 0.25); gl.uniform1f(u.white, sky.bloomWhite ?? 1); });
    gl.bindVertexArray(null);
  }

  drawSheet() {
    const { flat } = this.pane, grid = this.grid;
    if (!(grid > 0) && !this.walk && !this.brush && !this.area && !this.tall && !flat) return;
    const { gl, land } = this, { p, u } = this.sheet;
    gl.useProgram(p); gl.bindVertexArray(this.empty); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.depthMask(false);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -6);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.heights); gl.uniform1i(u.heights, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.states); gl.uniform1i(u.states, 1); gl.activeTexture(gl.TEXTURE0);
    gl.uniformMatrix4fv(u.camera, false, this.matrix); gl.uniform2i(u.extent, land.w, land.l); gl.uniform1f(u.lift, 0.02);
    gl.uniform1f(u.grid, grid); gl.uniform1i(u.walls, flat && !this.walk && !this.hidden.has('walls') ? 1 : 0); gl.uniform3f(u.tall, this.tall ? 1 : 0, this.lowest, this.highest); gl.uniform1i(u.walk, this.walk ? 1 : 0);
    const b = this.brush, a = this.area;
    gl.uniform4f(u.brush, ...(b ? [b.x, b.y, b.r, b.soft ?? 1] : [0, 0, 0, 0])); gl.uniform1i(u.square, b?.square ? 1 : 0);
    gl.uniform4f(u.area, ...(a ? [a.x, a.y, a.w, a.l] : [0, 0, 0, 0])); gl.uniform3fv(u.brushColour, this.colour);
    gl.drawArrays(gl.TRIANGLES, 0, land.area * 6);
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.enable(gl.CULL_FACE); gl.depthMask(true);
  }

  /** The number of the object at a point of the picture, or 0 */
  pick(px, py) {
    const { gl, canvas } = this;
    if (!this.land || !this.eye) return 0;
    this.place(this.paneAt(px));
    const w = canvas.width, h = canvas.height, x = Math.floor(px * w / canvas.clientWidth), y = h - 1 - Math.floor(py * h / canvas.clientHeight);
    if (!this.pickBuffer || this.pickBuffer.w !== w || this.pickBuffer.h !== h) {
      if (this.pickBuffer) { gl.deleteFramebuffer(this.pickBuffer.f); gl.deleteRenderbuffer(this.pickBuffer.a); gl.deleteRenderbuffer(this.pickBuffer.b); }
      const f = gl.createFramebuffer(), a = gl.createRenderbuffer(), b = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, a); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA32UI, w, h);
      gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, a); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, b);
      this.pickBuffer = { f, a, b, w, h };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickBuffer.f);
    this.port(w, h); gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, 1, 1);
    gl.clearBufferuiv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.depthMask(true);
    const u = this.bind(this.numbers); gl.uniformMatrix4fv(u.camera, false, this.matrix);
    const all = this.inSight();
    for (const pass of [SOLID, CLEAR]) for (const one of all) this.draw(u, one, pass, pass === SOLID ? [GROUND, OBJECTS] : [OBJECTS], true);
    const out = new Uint32Array(4);
    gl.readPixels(x, y, 1, 1, gl.RGBA_INTEGER, gl.UNSIGNED_INT, out);
    gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
    return out[0] < 0x80000000 && this.land.order ? this.land.order[out[0]] ?? 0 : out[0];
  }

  /** A small picture of an object or an NPC, as a canvas */
  async portrait(kind, id, shape, yaw = kind === 'npc' ? 0.45 : 0.6, dots = 144) {
    const mesh = await this.model(kind, id, shape).ready;
    if (!mesh || !mesh.corners) return null;
    const gl = this.gl;
    if (this.blur) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.pictures); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); this.blur = false; }
    if (!this.small) {
      const f = gl.createFramebuffer(), a = gl.createRenderbuffer(), b = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, a); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, dots * 2, dots * 2); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, dots * 2, dots * 2);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, a); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, b);
      this.small = f;
    }
    const mid = mesh.low.map((v, i) => (v + mesh.high[i]) / 2), half = Math.max(0.1, Math.hypot(...mesh.low.map((v, i) => mesh.high[i] - v)) / 2) * 0.86, pitch = 0.45;
    const eye = [mid[0] - Math.sin(yaw) * Math.cos(pitch) * 50, mid[1] + Math.sin(pitch) * 50, mid[2] - Math.cos(yaw) * Math.cos(pitch) * 50];
    const side = dots * 2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.small); gl.viewport(0, 0, side, side); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
    const u = this.bind(this.shapes); this.light(u, SKY, eye, mid); gl.uniform1i(u.marked, 0); gl.uniform1ui(u.hover, 0); gl.uniform2f(u.fog, 1, 0); gl.uniform1f(u.cut, 0.3);
    gl.uniformMatrix4fv(u.camera, false, mul(flat(half, 0.1, 200), look([eye[0], eye[1], -eye[2]], [mid[0], mid[1], -mid[2]])));
    for (const pass of [SOLID, CLEAR]) { if (pass === CLEAR) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } this.draw(u, { mesh, x: 0, y: 0, h: 0, yaw: 0, own: 0, person: true, bare: true }, pass, [OBJECTS]); }
    const pixels = new Uint8ClampedArray(side * side * 4);
    gl.readPixels(0, 0, side, side, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
    const out = document.createElement('canvas'); out.width = out.height = dots;
    const full = document.createElement('canvas'); full.width = full.height = side; full.getContext('2d').putImageData(new ImageData(pixels, side, side), 0, 0);
    const c = out.getContext('2d'); c.imageSmoothingQuality = 'high'; c.translate(0, dots); c.scale(1, -1); c.drawImage(full, 0, 0, dots, dots);
    if (this.models.size > 1500) this.forget();
    return out;
  }
  /** Draws an object that turns, on a canvas of the page. It is drawn in a corner of the large picture first, which is drawn over right after. */
  turntable(to, id, shape, yaw, pitch, back) {
    const m = this.model('object', id, shape), moving = this.moves && this.motion(`object=${id}&shape=${shape}&rotation=0`), all = m.mesh, mesh = moving && moving.poses.length ? this.pose(moving, performance.now() - this.started, 0) : all;
    if (!mesh?.corners) return false;
    const { gl, canvas } = this, w = Math.min(to.width, canvas.width), side = Math.min(to.height, canvas.height), mid = all.low.map((v, i) => (v + all.high[i]) / 2), half = Math.max(0.1, Math.hypot(...all.low.map((v, i) => all.high[i] - v)) / 2) * 1.02;
    if (this.blur) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.pictures); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); this.blur = false; }
    const eye = [mid[0] - Math.sin(yaw) * Math.cos(pitch) * 80, mid[1] + Math.sin(pitch) * 80, mid[2] - Math.cos(yaw) * Math.cos(pitch) * 80];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, side); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w, side); gl.clearColor(...back, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
    const u = this.bind(this.shapes); this.light(u, SKY, eye, mid); gl.uniform1i(u.marked, 0); gl.uniform1ui(u.hover, 0); gl.uniform2f(u.fog, 1, 0); gl.uniform1f(u.cut, 0.3);
    const near = flat(half, 0.1, 300); near[0] *= side / w; gl.uniformMatrix4fv(u.camera, false, mul(near, look([eye[0], eye[1], -eye[2]], [mid[0], mid[1], -mid[2]])));
    for (const pass of [SOLID, CLEAR]) { if (pass === CLEAR) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); } this.draw(u, { mesh, x: 0, y: 0, h: 0, yaw: 0, own: 0, person: true, bare: true }, pass, [OBJECTS]); }
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
    to.getContext('2d').drawImage(canvas, 0, canvas.height - side, w, side, 0, 0, to.width, to.height);
    return true;
  }
  /** Lets go of a land that was put aside */
  drop(k) { for (const c of k.chunks.values()) this.free(c.mesh); for (const t of [k.heights, k.states]) if (t) this.gl.deleteTexture(t); }

  /** Lets go of models that are not on the screen */
  forget() {
    const keep = new Set([...this.stand, ...this.ghosts].map(s => (s.kind || 'npc') + s.id + '/' + (s.shape ?? 10) + '/' + (s.rot ?? 0)));
    for (const [key, m] of this.models) if (m.mesh && !keep.has(key)) { this.free(m.mesh); this.models.delete(key); }
  }
}
