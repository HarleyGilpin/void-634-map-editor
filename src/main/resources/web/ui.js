// Small helpers for the page, and the lists and pictures that several tools share
import { call, json } from './land.js';

export function h(tag, props = {}, ...inside) {
  const [name, ...classes] = tag.split('.'), e = document.createElement(name || 'div');
  if (classes.length) e.className = classes.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') Object.assign(e.style, v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...inside.flat(9).filter(x => x !== null && x !== undefined && x !== false));
  return e;
}
export const $ = q => document.querySelector(q);

const ICONS = {
  select: 'M5 3l14 8-6 1.5L10 19z', land: 'M2 19l6-10 4 6 3-4 7 8z', paint: 'M4 20c3 0 4-1 4-3a2.5 2.5 0 015 0c0 3-4 4-9 3zM12 13l7-9 2 2-8 8z', objects: 'M12 3l3.5 6H14l3.500 5H13v6h-2v-6H6.500L10 9H8.500z',
  pieces: 'M4 9l8-5 8 5v10H4zM10 19v-5h4v5', people: 'M12 4a3 3 0 110 6 3 3 0 010-6zM6 20c0-5 2.500-7.500 6-7.500S18 15 18 20', travel: 'M6 21V3M6 4h11l-3 4 3 4H6', blocked: 'M12 3a9 9 0 110 18 9 9 0 010-18zM6 6l12 12',
  lamps: 'M9 18h6M10 21h4M12 3a6 6 0 013.5 10.900c-.9.7-1 1.300-1 2.100h-5c0-.8-.1-1.400-1-2.100A6 6 0 0112 3z', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 110 6 3 3 0 010-6', minus: 'M5 12h14', sign: 'M12 21c-4-5-6.500-8-6.500-11.500a6.500 6.500 0 0113 0C18.500 13 16 16 12 21zM12 7a2.500 2.500 0 110 5 2.500 2.500 0 010-5', flat: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16', high: 'M3 20h18M5 16l4-7 3 4 3-9 4 12',
  play: 'M7 4l13 8-13 8z', save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', into: 'M12 4v11M7 10l5 5 5-5M5 20h14', out: 'M12 15V4M7 9l5-5 5 5M5 20h14', camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 10a3 3 0 110 6 3 3 0 010-6',
  sky: 'M12 8a4 4 0 110 8 4 4 0 010-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2', undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 010 10', redo: 'M15 7l5 5-5 5M20 12H9a5 5 0 000 10', back: 'M15 5l-7 7 7 7', walk: 'M13 3.500a1.500 1.500 0 110 3 1.500 1.500 0 010-3zM8 21l3-7 3 3v4M7 12l3-4 4 1 2 3h3M11 14l1-5',
  turn: 'M20 5v5h-5M19.500 10A8 8 0 104 13', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', copy: 'M9 9h11v11H9zM5 15V4h11', plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 110 14 7 7 0 010-14zM16 16l5 5', star: 'M12 4l2.500 5.200 5.500.800-4 4 1 5.700-5-2.700-5 2.700 1-5.700-4-4 5.500-.800z', world: 'M12 3a9 9 0 110 18 9 9 0 010-18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18', pin: 'M9 3h6l-1 6 4 4H6l4-4zM12 13v8', more: 'M5 12h.01M12 12h.01M19 12h.01', help: 'M9 9a3 3 0 116 0c0 2-3 2-3 5M12 18h.01', grid: 'M4 4h16v16H4zM4 12h16M12 4v16', game: 'M12 3v11M7 10l5 5 5-5M4 19h16',
};
export function icon(name, size = 20) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', ICONS[name]); s.append(p);
  return s;
}

addEventListener('keydown', e => { if (e.repeat && e.key === 'Enter' && e.target.tagName === 'BUTTON') e.preventDefault(); }, true);

export function toast(text, kind = '') {
  for (const old of $('#toasts').children) if (old.textContent === text) old.remove();
  const t = h('.toast' + (kind ? '.' + kind : ''), { role: 'status' }, text);
  $('#toasts').append(t);
  setTimeout(() => t.classList.add('gone'), kind === 'bad' ? 6500 : 3200); setTimeout(() => t.remove(), kind === 'bad' ? 7000 : 3700);
}

/**
 * A bar for something that takes a moment. It only moves with what is really done: as long as nobody knows how much that is, it says so by
 * going to and fro.
 */
export function busy(title) {
  const bar = h('i'), words = h('span.grow', {}, title), much = h('b'), track = h('.track.unknown', {}, bar), box = h('.busy', { role: 'progressbar', 'aria-label': title }, h('.row', {}, words, much), track), leave = wait => { setTimeout(() => box.classList.add('gone'), wait); setTimeout(() => box.remove(), wait + 400); };
  let over = false; $('#toasts').append(box);
  return {
    at(part, text) { if (over) return; if (text) words.textContent = `${title}: ${text.toLowerCase()}`; const known = part !== null && part !== undefined; track.classList.toggle('unknown', !known); bar.style.width = known ? part * 100 + '%' : ''; much.textContent = known ? Math.floor(part * 100) + '%' : ''; if (known) box.setAttribute('aria-valuenow', Math.floor(part * 100)); },
    done(text) { this.at(1); over = true; words.textContent = text; much.textContent = '\u2713'; box.classList.add('good'); leave(2200); },
    fail() { over = true; leave(0); },
  };
}

/** A window over the page. @return a function that closes it */
export function dialog(title, inside, { wide, onclose } = {}) {
  const before = document.activeElement;
  const close = () => {
    if (!shade.isConnected) return;
    shade.remove(); removeEventListener('keydown', key, true); onclose?.();
    // The second click of a double click is not for what is behind the window, and neither is the Enter that closed it
    if (window.event?.type === 'keydown') window.event.preventDefault();
    const shield = h('.shield'); document.body.prepend(shield); setTimeout(() => shield.remove(), 400);
    setTimeout(() => { if (!document.querySelector('.shade') && document.activeElement === document.body) before?.focus?.(); }, 200);
  };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const shade = h('.shade', { onpointerdown: e => { if (e.target === shade) close(); } }, h('.dialog' + (wide ? '.wide' : ''), { role: 'dialog', 'aria-label': title }, h('header', {}, h('h2', {}, title), h('button.quiet', { onclick: () => close(), 'aria-label': 'Close' }, '✕')), h('.body', {}, inside)));
  document.body.append(shade); addEventListener('keydown', key, true);
  shade.querySelector('input,button.main')?.focus();
  return close;
}
export function ask(title, text, yes, danger) {
  return new Promise(done => {
    let answer = false;
    const close = dialog(title, [h('p', {}, text), h('.row.end', {}, h('button', { onclick: () => close() }, 'No, go back'), h('button.main' + (danger ? '.danger' : ''), { onclick: () => { answer = true; close(); } }, yes))], { onclose: () => done(answer) });
  });
}

export function slider(name, min, max, step, value, change, show = v => v) {
  const out = h('output', {}, show(value));
  return h('label.slider', {}, h('span', {}, name, out), h('input', { type: 'range', min, max, step, value, oninput: e => { out.textContent = show(+e.target.value); change(+e.target.value); } }));
}
export function choice(options, value, change, cls = '') {
  const row = h('.choice' + cls, { role: 'radiogroup' });
  const set = v => { for (const b of row.children) { const on = b.value0 === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); } };
  for (const [v, name, tip] of options) { const b = h('button', { type: 'button', role: 'radio', title: tip, onclick: () => { set(v); change(v); } }, name); b.value0 = v; row.append(b); }
  set(value); row.set = set;
  return row;
}
export function check(name, value, change) { return h('label.check', {}, h('input', { type: 'checkbox', checked: value, onchange: e => change(e.target.checked) }), h('span', {}, name)); }

export const keep = { get(key, other) { try { return JSON.parse(localStorage.getItem('maps.' + key)) ?? other; } catch { return other; } }, set(key, value) { try { localStorage.setItem('maps.' + key, JSON.stringify(value)); } catch { /* it is only for comfort */ } } };

export const css = rgb => rgb < 0 ? 'transparent' : '#' + (rgb & 0xffffff).toString(16).padStart(6, '0');

/** A square with a floor on it: its picture in its colour */
const swatches = new Map();
export function swatch(floor, view) {
  const key = floor.texture + '/' + floor.tint;
  const c = h('canvas', { width: 48, height: 48 }), g = c.getContext('2d');
  g.fillStyle = css(floor.rgb); g.fillRect(0, 0, 48, 48);
  if (floor.rgb < 0) { g.strokeStyle = '#667'; g.setLineDash([4, 4]); g.strokeRect(3, 3, 42, 42); }
  if (floor.texture >= 0) {
    if (!swatches.has(key)) swatches.set(key, view.texture(floor.texture).then(() => {
      const dots = view.textures.get(floor.texture)?.dots; if (!dots) return null;
      // As the client draws it by day: the texture, in its tint, in the light of the sun
      const image = new ImageData(48, 48);
      for (let i = 0; i < 48 * 48; i++) { const at = ((i / 48 | 0) * 128 + i % 48) * 2 * 4; for (let k = 0; k < 3; k++) image.data[i * 4 + k] = dots[at + k] * Math.min(1, (floor.tint >> 16 - k * 8 & 255) / 255 * 1.65); image.data[i * 4 + 3] = 255; }
      return image;
    }));
    swatches.get(key).then(image => image && g.putImageData(image, 0, 0));
  }
  return c;
}

/** A picture of an object that turns by itself, and with the mouse. How it is turned is kept, since the panel is made anew all the time. */
const turned = { yaw: 0.6, pitch: 0.42, held: false, rest: 0 }, CALM = matchMedia('(prefers-reduced-motion: reduce)');
export function turner(S, id, shape, wide, high) {
  const sharp = Math.min(devicePixelRatio || 1, 2), c = h('canvas.turner', { width: wide * sharp, height: high * sharp, title: 'Drag to turn it', style: { height: high + 'px' } });
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); turned.held = true; });
  c.addEventListener('pointermove', e => { if (turned.held) { turned.yaw += e.movementX * 0.012; turned.pitch = Math.max(-0.3, Math.min(1.5, turned.pitch + e.movementY * 0.01)); } });
  for (const what of ['pointerup', 'pointercancel']) c.addEventListener(what, () => { turned.held = false; turned.rest = 2.5; });
  let waits = 60;
  // A wall with one side shows that one, and only swings a little: from behind there is nothing to see
  const side = shape < 4 || shape === 9 ? S.things.get(id)?.side : 0, front = side ? side === 1 ? Math.PI / 2 : -Math.PI / 2 : null;
  const swing = dt => { const to = front + (CALM.matches ? 0.5 : Math.sin(performance.now() / 1800) * 0.75), off = Math.atan2(Math.sin(to - turned.yaw), Math.cos(to - turned.yaw)); turned.yaw += Math.abs(off) > 1.6 ? off : off * Math.min(1, dt * 3); };
  S.turning.push({ draw(view, dt) {
    if (!c.isConnected) return waits-- > 0;
    if (S.turning.some(t => t.top && t !== this) && !this.top) return true; // the large one is over it
    turned.rest = Math.max(0, turned.rest - dt); if (!turned.held && !turned.rest) { if (front !== null) swing(dt); else if (!CALM.matches) turned.yaw += dt * 0.55; }
    view.turntable(c, id, shape, turned.yaw, turned.pitch, [0x11 / 255, 0x15 / 255, 0x1a / 255]); return true;
  }, get top() { return c.isConnected && !!c.closest('.dialog'); } });
  return c;
}

/** A list of pictures that can be as long as it likes, since only what is in sight is there */
export class Gallery {
  constructor({ cell = 84, draw, pick, tip }) {
    Object.assign(this, { cell, draw, pick, tip }); this.items = []; this.chosen = null; this.made = new Map();
    this.inner = h('.gallery-inner'); this.element = h('.gallery', { onscroll: () => this.fill() }, this.inner);
    new ResizeObserver(() => { this.clear(); this.fill(); }).observe(this.element);
  }
  set(items) { this.items = items; this.element.scrollTop = 0; this.clear(); this.fill(); }
  clear() { for (const e of this.made.values()) e.remove(); this.made.clear(); }
  fill() {
    const w = this.inner.clientWidth || this.element.clientWidth, across = Math.max(1, Math.floor(w / this.cell)), side = w / across, tall = side + 18;
    this.inner.style.height = Math.ceil(this.items.length / across) * tall + 'px';
    const from = Math.max(0, Math.floor(this.element.scrollTop / tall) - 1) * across, to = Math.min(this.items.length, from + (Math.ceil(this.element.clientHeight / tall) + 3) * across);
    for (const [i, e] of this.made) if (i < from || i >= to) { e.remove(); this.made.delete(i); }
    for (let i = from; i < to; i++) if (!this.made.has(i)) {
      const item = this.items[i], e = h('button.item' + (item === this.chosen ? '.on' : ''), { title: this.tip(item), onclick: () => { this.chosen = item; for (const x of this.made.values()) x.classList.toggle('on', x === e); this.pick(item); } });
      Object.assign(e.style, { left: i % across * side + 'px', top: Math.floor(i / across) * tall + 'px', width: side + 'px', height: tall + 'px' });
      this.draw(item, e); this.inner.append(e); this.made.set(i, e);
    }
  }
}

/** Portraits are made one after the other, and only for what is still in sight */
export class Portraits {
  constructor(view, things) { this.view = view; this.things = things; this.done = new Map(); this.line = []; this.busy = 0; }
  put(box, kind, id, shape) {
    const key = kind + id + '/' + shape, known = this.done.get(key);
    if (known !== undefined) { if (known) box.append(this.copy(known)); return; }
    this.line.push({ box, kind, id, shape, key }); this.next();
  }
  copy(c) { const o = h('canvas', { width: c.width, height: c.height }); o.getContext('2d').drawImage(c, 0, 0); return o; }
  next() {
    while (this.busy < 4 && this.line.length) {
      const one = this.line.pop();
      if (!one.box.isConnected) { if (one.tried) continue; one.tried = true; setTimeout(() => { this.line.push(one); this.next(); }, 30); continue; }
      this.busy++;
      this.view.portrait(one.kind, one.id, one.shape, one.kind === 'object' && (one.shape < 4 || one.shape === 9) && this.things.get(one.id)?.side === 2 ? -0.6 : undefined).then(c => { this.done.set(one.key, c); if (this.done.size > 3000) this.done.delete(this.done.keys().next().value); if (c && one.box.isConnected) one.box.append(this.copy(c)); else if (!c) one.box.classList.add('nothing'); }).catch(() => {}).finally(() => { this.busy--; this.next(); });
    }
  }
}

/**
 * A place by its numbers: a tile (3222 3218, and its floor if there is one), a square (50 50), the number of a square (12850), or all of
 * it as the game shows it (0,50,50,22,18). @return null if it is something else
 */
export function seek(text) {
  if (/[^\d\s.,;:/|()-]/.test(text.replace(/tele|pos|tile|square|[xyz]\s*[=:]/gi, ''))) return null;
  const n = (text.match(/\d+/g) || []).map(Number), square = (x, y, i = 32, j = 32, level = 0) => ({ x: x * 64 + i, y: y * 64 + j, level, square: i === 32 && j === 32, given: [x, y] });
  if (n.length === 5) return square(n[1], n[2], n[3], n[4], Math.min(3, n[0]));
  if (n.length === 1) return n[0] > 255 && n[0] < 65536 ? square(n[0] >> 8, n[0] & 255) : null;
  if (n.length !== 2 && n.length !== 3) return null;
  return n[0] < 256 && n[1] < 256 ? square(n[0], n[1]) : { x: n[0], y: n[1], level: Math.min(3, n[2] || 0), square: false, given: [n[0], n[1]] };
}

export { call, json };
