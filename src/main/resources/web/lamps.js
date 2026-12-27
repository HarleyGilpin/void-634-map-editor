// The lamps of a map as the client has them, see EnvironmentLight, MapRegion.registerLight and Static358 of the client. A tile keeps the first
// four lamps that reach it, and an object is lit by those of the tiles it stands on. The ground is lit by all of them.
import { BRIDGE, LEVELS, STEPS, binary, size } from './land.js';

export const IN_TILE = 128, FARTHEST = 24, OWN = 31;
const PALETTE = 65536, NOISE = 2048, WIDE = 2048, IN_ROW = 256, IN_OBJECT = 4;

/** Pattern, frequency, amplitude and what is always there, for each way to flicker. All others do not flicker. */
const FLICKER = { 2: [1, 2048, 2048, 0], 3: [1, 4096, 2048, 0], 4: [4, 2048, 2048, 0], 5: [4, 8192, 2048, 0], 6: [3, 2048, 768, 1280], 7: [3, 4096, 768, 1280], 8: [3, 2048, 1024, 1024], 9: [3, 4096, 1024, 1024], 10: [3, 2048, 512, 1536], 11: [3, 4096, 512, 1536], 12: [2, 2048, 2048, 0], 13: [2, 8192, 2048, 0], 14: [1, 2048, 768, 1280], 15: [1, 4096, 512, 1536], 16: [1, 8192, 256, 1792] };
const STEADY = [0, 2048, 2048, 0];

/** The sides of a wall that one sees from each direction */
const FACING = [19, 55, 38, 155, 255, 110, 137, 205, 76];
/** The tile on the other side, for each side of a wall */
const BEYOND = { 1: [-1, 0], 2: [0, 1], 4: [1, 0], 8: [0, -1], 16: [-1, 1], 32: [1, 1], 64: [1, -1], 128: [-1, -1] };

let known = null;
/** The colours of the client, and what it flickers by */
export const lights = () => known ||= binary('lights').then(data => {
  const all = new Int32Array(data), types = [];
  for (let i = PALETTE + NOISE; i < all.length; i += 4) types.push([...all.subarray(i, i + 4)]);
  return { palette: all.subarray(0, PALETTE), noise: all.subarray(PALETTE, PALETTE + NOISE), types };
});
/** The colour of the client for one of a picture, with how bright it is apart, from 1 to 127. The client makes its colours brighter by a power of 0.7. */
export function colourOf(rgb, bright) {
  const [r, g, b] = [16, 8, 0].map(k => ((rgb >> k & 255) / 255) ** (1 / 0.7)), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, sum = hi + lo;
  const strong = d ? d / sum : 0, hue = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.min(63, Math.floor(hue / 6 * 64)) << 10 | Math.min(7, Math.floor(strong * 8)) << 7 | bright;
}
/** The same colour at its clearest, to show it to somebody */
export const clear = colour => colour & 0xff80 | 63;

export const tileOf = l => [Math.floor(l.x / IN_TILE), Math.floor(l.y / IN_TILE)];

/** Which of the tiles in its reach a lamp lights, a row at a time from the south west */
export function mask(l) {
  const n = l.reach * 2 + 1, out = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) { const row = l.rows ? l.rows[y] : n, from = Math.min(row >> 8, n - 1), to = Math.min(n, from + (row & 255)); for (let x = from; x < to; x++) out[y * n + x] = 1; }
  return out;
}
/** The other way around. A row can only have one piece, and that is the longest. */
export function rows(mask, reach) {
  const n = reach * 2 + 1, out = [];
  for (let y = 0; y < n; y++) {
    let best = 0, length = 0;
    for (let x = 0, from = 0; x <= n; x++) if (x === n || !mask[y * n + x]) { if (x - from > length) { best = from; length = x - from; } from = x + 1; }
    out.push(best << 8 | length);
  }
  return out.every(row => row === n) ? undefined : out;
}
/** The tiles that the light gets to without going through a wall */
export function inRoom(l, land, walls) {
  const n = l.reach * 2 + 1, [cx, cy] = tileOf(l), out = new Uint8Array(n * n), line = [[l.reach, l.reach]];
  out[l.reach * n + l.reach] = 1;
  for (let k = 0; k < line.length; k++) {
    const [x, y] = line[k], here = walls[(cx - l.reach + x) * land.l + cy - l.reach + y];
    for (const [i, j, bit] of [[-1, 0, 2], [0, 1, 4], [1, 0, 8], [0, -1, 16]]) {
      const a = x + i, b = y + j;
      if (a < 0 || b < 0 || a >= n || b >= n || out[b * n + a] || here & bit || !land.has(cx - l.reach + a, cy - l.reach + b)) continue;
      out[b * n + a] = 1; line.push([a, b]);
    }
  }
  return rows(out, l.reach);
}
/** Turns a lamp of a piece that is so many tiles wide clockwise once */
export function turnLamp(l, w) {
  const n = l.reach * 2 + 1, old = mask(l), out = new Uint8Array(n * n);
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) out[(n - 1 - x) * n + y] = old[y * n + x];
  return { ...l, x: l.y, y: w * IN_TILE - 1 - l.x, rows: l.rows ? rows(out, l.reach) : undefined };
}

export class Lamps {
  constructor(view) { this.view = view; this.list = []; this.old = false; this.flickers = false; this.blank(); lights().then(all => { this.all = all; this.old = true; }).catch(() => {}); }
  blank() { const { gl } = this.view; this.shining = this.view.data(gl.RGBA32F, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4)); this.lit = this.view.data(gl.RGBA16UI, 1, 1, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, new Uint16Array(4)); this.tiles = this.view.data(gl.R8UI, 1, 1, gl.RED_INTEGER, gl.UNSIGNED_BYTE, new Uint8Array(1)); }
  set(list) { this.list = list || []; this.old = true; }
  get on() { return this.list.length > 0 && !!this.slots; }

  /** Finds out what each lamp lights, if something has changed, and how bright each of them is now */
  update(eye, clock, moves) {
    const { view, list } = this, { land } = view;
    if (!this.all || !land || !view.things) return;
    if (this.old || this.land !== land) { this.old = false; this.land = land; if (list.length) this.build(); else this.slots = null; this.seen = null; }
    if (!this.on) return;
    const at = Math.floor(eye[0]) + ',' + Math.floor(eye[2]);
    if (at !== this.seen) { this.seen = at; this.sides(Math.floor(eye[0]), Math.floor(eye[2])); }
    if (this.fresh || this.flickers) { this.fresh = false; this.shine(clock, moves); }
  }

  build() {
    const { list, view } = this, { land, things } = view, slots = this.slots = new Uint16Array(LEVELS * land.area * IN_OBJECT); let total = 0;
    for (const l of list) total += (l.reach * 2 + 1) ** 2;
    const tiles = new Uint8Array(WIDE * Math.ceil(total / WIDE)); let next = 0;
    this.where = list.map((l, i) => {
      const n = l.reach * 2 + 1, [cx, cy] = tileOf(l), left = cx - l.reach, bottom = cy - l.reach, own = mask(l), first = next; next += n * n;
      const lit = (x, y) => y >= 0 && y < n && x > 0 && x < n && !!own[y * n + x] && !!own[y * n + x - 1];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (own[y * n + x] && land.has(left + x, bottom + y)) {
        for (let level = l.below ? 0 : l.level; level <= (l.above ? LEVELS - 1 : l.level); level++) for (let k = 0, at = land.at(level, left + x, bottom + y) * IN_OBJECT; k < IN_OBJECT; k++) if (!slots[at + k]) { slots[at + k] = i + 1; break; }
        // Where a slanted wall stands at the edge of the light, only the half on this side is lit
        let how = 1; const wall = land.on(l.level, left + x, bottom + y).find(o => o.shape === 9);
        if (wall) {
          const side = wall.rot & 1 ? -1 : 1; let west = x > 0 && !!own[y * n + x - 1], east = x < n - 1 && !!own[y * n + x + 1];
          if (!west) west = lit(x, y + side); if (!east) east = lit(x, y - side);
          if (west !== east) how = side > 0 ? west ? 4 : 2 : west ? 3 : 5;
        }
        tiles[first + y * n + x] = how;
      }
      return { left, bottom, n, first, level: l.level, h: land.corner(l.level, cx, cy) / STEPS + l.high / IN_TILE, range: l.reach + 0.5 };
    });
    // The objects that are lit from one side only are looked at again when the camera moves
    this.sided = []; let highest = 0; const some = [];
    for (const o of land.objects.values()) {
      const level = o.level - (land.flags[land.at(1, o.x, o.y)] & BRIDGE ? 1 : 0); if (level < 0) continue;
      const n = view.near(o.n), one = { o, level, n }; if (n >= WIDE * 1024) continue;
      if (o.shape <= 3 || o.shape === 9) { if (this.about(level, o.x, o.y)) { this.sided.push(one); highest = Math.max(highest, n); } continue; }
      const [w, l] = o.shape === 22 ? [1, 1] : size(things.get(o.id), o.shape, o.rot), found = [];
      for (let x = o.x; x < o.x + w && found.length < IN_OBJECT; x++) for (let y = o.y; y < o.y + l && found.length < IN_OBJECT; y++) for (const i of this.on4(level, x, y)) if (!found.includes(i) && found.length < IN_OBJECT) found.push(i);
      if (found.length) { some.push([n, found]); highest = Math.max(highest, n); }
    }
    this.numbers = new Uint16Array(WIDE * IN_OBJECT * ((highest >> 11) + 1));
    for (const [n, found] of some) this.numbers.set(found, n * IN_OBJECT);
    const { gl } = view; for (const t of [this.tiles, this.lit, this.shining]) if (t) gl.deleteTexture(t);
    this.tiles = view.data(gl.R8UI, WIDE, tiles.length / WIDE, gl.RED_INTEGER, gl.UNSIGNED_BYTE, tiles);
    this.lit = view.data(gl.RGBA16UI, WIDE, (highest >> 11) + 1, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, this.numbers);
    this.bright = new Float32Array(IN_ROW * 2 * 4 * Math.ceil(list.length / IN_ROW));
    this.shining = view.data(gl.RGBA32F, IN_ROW * 2, this.bright.length / 8 / IN_ROW, gl.RGBA, gl.FLOAT, this.bright);
    this.flickers = list.some(l => this.how(l)[0]); this.fresh = true;
  }
  about(level, x, y) { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (this.view.land.has(x + i, y + j) && this.slots[this.view.land.at(level, x + i, y + j) * IN_OBJECT]) return true; return false; }
  /** The lamps on a tile, counted from 1 */
  on4(level, x, y) { const { land } = this.view; if (!this.slots || level < 0 || !land.has(x, y)) return []; const at = land.at(level, x, y) * IN_OBJECT; return [...this.slots.subarray(at, at + IN_OBJECT)].filter(i => i); }

  /** Those that light somebody who stands there */
  around(s) { const four = [0, 0, 0, 0]; this.on4(s.level, Math.floor(s.x), Math.floor(s.y)).forEach((n, i) => { four[i] = n; }); return four; }

  /** A wall takes the light from the side that is looked at */
  sides(ex, ey) {
    if (!this.sided.length) return;
    for (const { o, level, n } of this.sided) {
      let found;
      if (o.shape === 9) {
        const a = o.x - ex, b = o.y - ey, by = o.rot & 1 ? b > -a ? [-1, -1] : [1, 1] : a >= b ? [-1, 1] : [1, -1], near = [...this.on4(level, o.x, o.y + by[1]), ...this.on4(level, o.x + by[0], o.y)];
        found = this.on4(level, o.x, o.y).filter(i => near.includes(i));
      } else {
        const sides = o.shape === 0 ? [1 << o.rot] : o.shape === 2 ? [1 << o.rot, 1 << (o.rot + 1 & 3)] : [16 << o.rot];
        const facing = FACING[(ex === o.x ? 1 : ex < o.x ? 2 : 0) + (ey === o.y ? 3 : ey > o.y ? 6 : 0)];
        found = sides.some(s => s & facing) ? this.on4(level, o.x, o.y) : this.on4(level, o.x + BEYOND[sides[0]][0], o.y + BEYOND[sides[0]][1]);
      }
      this.numbers.fill(0, n * IN_OBJECT, n * IN_OBJECT + IN_OBJECT); this.numbers.set(found, n * IN_OBJECT);
    }
    const { gl } = this.view; gl.bindTexture(gl.TEXTURE_2D, this.lit); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDE, this.numbers.length / WIDE / IN_OBJECT, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, this.numbers);
  }

  how(l) { return l.flicker === OWN ? this.all.types[l.type] || STEADY : FLICKER[l.flicker] || STEADY; }
  /** How bright a lamp is, from 0 to 1. The clock counts the 50 cycles of the client in a second. */
  strength(l, clock, moves) {
    const [pattern, frequency, amplitude, always] = this.how(l), at = Math.floor(clock * frequency / 50) + l.phase * 256 & 2047;
    const wave = !moves ? 2048 : pattern === 1 ? (Math.trunc(Math.sin(at / 2048 * 2 * Math.PI) * 16384) >> 4) + 1024 : pattern === 2 ? at : pattern === 3 ? this.all.noise[at] >> 1 : pattern === 4 ? at >> 10 << 11 : pattern === 5 ? (at < 1024 ? at : 2048 - at) << 1 : 2048;
    return Math.max(0, Math.min(1, ((amplitude * wave >> 11) + always) / 2048));
  }
  shine(clock, moves) {
    const { bright } = this, { gl } = this.view;
    this.list.forEach((l, i) => {
      const rgb = this.all.palette[l.colour], k = this.where[i].strength = this.strength(l, Math.floor(clock), moves);
      bright.set([l.x / IN_TILE, this.where[i].h, l.y / IN_TILE, this.where[i].range, (rgb >> 16 & 255) / 255, (rgb >> 8 & 255) / 255, (rgb & 255) / 255, k], i * 8);
    });
    gl.bindTexture(gl.TEXTURE_2D, this.shining); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, IN_ROW * 2, bright.length / 8 / IN_ROW, gl.RGBA, gl.FLOAT, bright);
  }

  bind(u) {
    const { gl } = this.view;
    if (u.tiles) gl.uniform1i(u.tiles, 6);
    [this.shining, this.lit, this.tiles].forEach((t, i) => { gl.activeTexture(gl.TEXTURE4 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.activeTexture(gl.TEXTURE0);
  }
}
