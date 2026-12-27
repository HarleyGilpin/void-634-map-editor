// The small map in the corner, as the game has it: round, turning with the camera, with the signs of the game and its compass
import { call, json } from './land.js';
import { h, keep } from './ui.js';

const DOTS = 4, CHUNK = 16, PIECE = DOTS * CHUNK, MOST = 60, WAIT = 350, LEAST = 1.5, GREATEST = 16;
const pictures = new Map();
/** A picture of the game, or null if it has none. Once it is there, it is also in the picture of the promise. */
export const picture = path => {
  if (!pictures.has(path)) { const one = new Promise(done => { const i = new Image(); i.onload = () => { one.picture = i; done(i); }; i.onerror = () => done(null); i.src = '/api/' + path; }); pictures.set(path, one); }
  return pictures.get(path);
};
export const signPicture = id => picture('sign?id=' + id);
/** The same to put on the page. All of them are drawn larger by the same, since some are only a dot on the small map. */
export const signImage = id => h('img.sign', { src: '/api/sign?id=' + id, alt: '', onload: e => { e.target.style.width = e.target.naturalWidth * 1.6 + 'px'; } });
export const NPC_DOT = 'mark?name=mapdots&number=1';

export class SmallMap {
  /** @param go what to do with a tile that was clicked */
  constructor(box, S, go) {
    this.S = S; this.go = go; this.plans = new WeakMap(); this.tiles = keep.get('smallmap', 4);
    this.canvas = h('canvas', { title: 'Click to go there, drag to look around, and turn the wheel to come closer' });
    this.compass = h('button.compass', { title: 'Look to the north', 'aria-label': 'Look to the north', onclick: () => { S.view.camera.yaw = 0; S.look = true; } });
    picture('mark?name=compass&number=0').then(i => { if (i) this.compass.append(this.needle = i); else this.compass.append(this.needle = h('b', {}, 'N')); });
    picture(NPC_DOT);
    box.prepend(h('.ring', {}, this.canvas), this.compass);
    let drag = null; const c = this.canvas;
    c.addEventListener('pointerdown', e => { if (e.button) return; drag = { x: e.clientX, y: e.clientY, far: 0 }; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', e => {
      if (!drag) return; const by = [e.clientX - drag.x, e.clientY - drag.y]; drag.far += Math.hypot(...by); drag.x = e.clientX; drag.y = e.clientY;
      if (drag.far < 5 || S.tool?.me) return;
      const [x, y] = this.turned(-by[0], by[1]), v = S.view.camera; v.x = Math.max(0, Math.min(S.land.w, v.x + x)); v.y = Math.max(0, Math.min(S.land.l, v.y + y)); S.look = true;
    });
    c.addEventListener('pointerup', e => { const d = drag; drag = null; if (d && d.far < 5) { const [x, y] = this.at(e); if (S.land.has(Math.floor(x), Math.floor(y))) this.go(x, y); } });
    c.addEventListener('pointercancel', () => { drag = null; });
    c.addEventListener('wheel', e => { e.preventDefault(); this.tiles = Math.max(LEAST, Math.min(GREATEST, this.tiles * Math.exp(-e.deltaY * 0.0012))); if (Math.abs(this.tiles - 4) < 0.15) this.tiles = 4; keep.set('smallmap', this.tiles); }, { passive: false });
  }

  /** Where up is on it: where the camera looks, or north beside a map from above */
  get yaw() { const { view } = this.S; return view.mode === 'flat' && !view.single ? 0 : view.camera.yaw; }
  /** Dots to the right and up as tiles to the east and north */
  turned(right, up) { const a = this.yaw, c = Math.cos(a) / this.tiles, s = Math.sin(a) / this.tiles; return [right * c + up * s, up * c - right * s]; }
  at(e) { const b = this.canvas.getBoundingClientRect(), v = this.S.view.camera, [x, y] = this.turned(e.clientX - b.left - b.width / 2, b.top + b.height / 2 - e.clientY); return [v.x + x, v.y + y]; }

  /** The picture of a level of the land that is open, which is asked for if it is not there */
  plan() {
    const { S } = this, { land } = S, level = S.world ? 0 : S.level;
    if (!this.plans.has(land)) this.plans.set(land, []);
    const all = this.plans.get(land);
    if (!all[level]) {
      const base = h('canvas', { width: land.w * DOTS, height: land.l * DOTS });
      all[level] = { base, level, signs: [], old: new Set(), whole: true, asked: 0, busy: false, since: performance.now(), first: performance.now() }; this.sketch(base);
    }
    const p = all[level], now = performance.now();
    // The land itself comes first, and somebody who draws is not asked after with every tile
    if (!p.busy && now > p.asked && (p.whole || p.old.size) && (now - p.since > WAIT || now - p.first > 1500) && (!S.view.left || now - p.first > 4000)) this.load(p, land);
    return p;
  }
  /** Until the picture of the game is there, each tile has the colour of its floor */
  sketch(base) {
    const { land, colour } = this.S, image = new ImageData(land.w, land.l), small = h('canvas', { width: land.w, height: land.l });
    for (let x = 0; x < land.w; x++) for (let y = 0; y < land.l; y++) { const i = x * land.l + y, rgb = colour(land.under[i], land.over[i]), k = ((land.l - 1 - y) * land.w + x) * 4; if (rgb >= 0) { image.data[k] = rgb >> 16 & 255; image.data[k + 1] = rgb >> 8 & 255; image.data[k + 2] = rgb & 255; image.data[k + 3] = 255; } }
    small.getContext('2d').putImageData(image, 0, 0); const g = base.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(small, 0, 0, base.width, base.height);
  }
  /** Pieces of the land that is open look different now, as [x, y] */
  change(list) {
    const now = performance.now();
    for (const p of this.plans.get(this.S.land) || []) if (p) { if (!p.old.size && !p.whole) p.first = now; for (const [x, y] of list) p.old.add(x + '.' + y); p.since = now; }
  }
  async load(p, land) {
    const { S } = this, { world } = S, whole = p.whole || p.old.size > MOST, pieces = whole ? [] : [...p.old], what = world ? `x=${world[0]}&y=${world[1]}&w=${land.w / 64}&h=${land.l / 64}` : 'id=' + S.info.id;
    p.busy = true; p.old.clear(); p.whole = false;
    try {
      const [image, signs] = await Promise.all([call(whole ? `plan?${what}&level=${p.level}` : `patches?${what}&level=${p.level}&pieces=${pieces}`).then(a => a.blob()).then(createImageBitmap), json(`signs?${what}&level=${p.level}`)]);
      const g = p.base.getContext('2d');
      if (whole) g.drawImage(image, 0, 0); else pieces.forEach((one, i) => { const [x, y] = one.split('.'); g.drawImage(image, 0, i * PIECE, PIECE, PIECE, x * PIECE, p.base.height - (+y + 1) * PIECE, PIECE, PIECE); });
      image.close(); p.signs = signs; signs.forEach(([, , id]) => signPicture(id));
    } catch { if (whole) p.whole = true; else pieces.forEach(one => p.old.add(one)); p.asked = performance.now() + 5000; }
    p.busy = false; p.drawn = (p.drawn || 0) + 1;
  }

  draw() {
    const { S, canvas: c } = this, { land, view } = S, v = view.camera, side = c.clientWidth; if (!side) return;
    const p = this.plan(), ratio = window.devicePixelRatio || 1, yaw = this.yaw, k = this.tiles, people = S.world ? [] : S.info.npcs, me = S.tool?.me;
    const ready = p.signs.map(([, , id]) => signPicture(id).picture ? 1 : 0).join('') + (picture(NPC_DOT).picture ? 1 : 0), now = [p.level, p.drawn, side, ratio, v.x, v.y, yaw, k, !!me, ready].join();
    if (this.last === now && this.lastOf === p && this.lastPeople === people) return;
    this.last = now; this.lastOf = p; this.lastPeople = people;
    const size = Math.round(side * ratio); if (c.width !== size) c.width = c.height = size;
    const g = c.getContext('2d'), cos = Math.cos(yaw) * k, sin = Math.sin(yaw) * k;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
    g.setTransform(ratio, 0, 0, ratio, size / 2, size / 2);
    g.save(); g.rotate(-yaw); g.scale(k / DOTS, k / DOTS); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(p.base, -v.x * DOTS, -(land.l - v.y) * DOTS); g.restore();
    // Signs and dots stay upright and as large as they are, see Minimap.drawDot of the client
    const put = (image, x, y) => { const e = x - v.x, n = y - v.y, right = e * cos - n * sin, up = n * cos + e * sin; if (image && Math.hypot(right, up) < side / 2 + 10) g.drawImage(image, Math.round((right - image.width / 2) * ratio) / ratio, Math.round((-up - image.height / 2) * ratio) / ratio); };
    g.imageSmoothingEnabled = ratio % 1 !== 0;
    for (const [x, y, id] of p.signs) put(signPicture(id).picture, x + 0.5, y + 0.5);
    for (const n of people) { const t = S.people.get(n.id); if (n.level === p.level && t?.onMap !== false) put(picture(NPC_DOT).picture, n.x + (t?.size || 1) / 2, n.y + (t?.size || 1) / 2); }
    if (!me) { g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.5; g.beginPath(); for (const a of [-0.45, 0.45]) { const t = view.mode === 'flat' && !view.single ? v.yaw + a : a; g.moveTo(Math.sin(t) * 5, -Math.cos(t) * 5); g.lineTo(Math.sin(t) * 22, -Math.cos(t) * 22); } g.stroke(); }
    g.fillStyle = '#fff'; g.fillRect(-1.5, -1.5, 3, 3); // as players see themselves
    if (this.needle) this.needle.style.transform = `rotate(${-yaw}rad)`;
  }
}
