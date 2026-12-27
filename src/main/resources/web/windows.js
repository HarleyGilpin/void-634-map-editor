// Larger windows: the whole map as a picture, the land maker, and the caches
import { STEPS, NAME, REVISION, call, json, noise } from './land.js';
import { NPC_DOT, picture, signPicture } from './small.js';
import { check, choice, dialog, h, icon, keep, seek, slider, toast } from './ui.js';

const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
export const download = (blob, name) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
/** Asks for a name. @return it, or null */
export const named = (title, value, yes, tip) => new Promise(done => {
  let answer = null; const box = h('input', { type: 'text', value, maxLength: 40, onkeydown: e => e.key === 'Enter' && ok() });
  const ok = () => { answer = box.value.trim() || null; close(); }, close = dialog(title, [tip ? h('p.muted', {}, tip) : null, h('label.group', {}, 'Name', box), h('.row.end', {}, h('button.main', { onclick: ok }, yes))], { onclose: () => done(answer) });
  box.select();
});

// ----------------------------------------------------------------------------------------------------------------- the whole map

const DOTS = 4;

/** The whole map as the game shows it on its small map. A click goes there. */
export async function bigMap(S) {
  const world = S.world, { land, info } = S, what = world ? `x=${world[0]}&y=${world[1]}&w=${land.w / 64}&h=${land.l / 64}` : 'id=' + info.id;
  // Tiles have the numbers of the game if the map has a place there
  const [left, bottom] = world || (info.inGame && info.place) || [0, 0], view = S.view;
  let level = Math.min(S.level, 3), base = null, dot = null, signs = [], zoom = 0, x = land.w * DOTS / 2, y = land.l * DOTS / 2, drag = null, last = 0;
  if (world) level = 0;
  const show = { signs: true, people: true, names: true, borders: true, camera: true, ...keep.get('bigmap', {}) };
  const canvas = h('canvas.world', { style: { minHeight: '380px', flex: '1' } }), where = h('span.muted'), save = h('button.main', { disabled: true, onclick: () => store() }, 'Save as a picture');
  const go = h('input', { type: 'text', placeholder: 'Go to tile, such as 32 40', style: { width: '210px' }, onkeydown: e => { if (e.key !== 'Enter') return; const p = seek(go.value); if (!p) return toast('Type the two numbers of a tile', 'bad'); let { x: i, y: j } = p; if (p.given[0] < 256 && land.has(...p.given)) [i, j] = p.given; else { i -= left * 64; j -= bottom * 64; } if (!land.has(i, j)) return toast(`This map goes from ${left * 64}, ${bottom * 64} to ${left * 64 + land.w - 1}, ${bottom * 64 + land.l - 1}`, 'bad'); visit(i, j); } });
  const visit = (i, j) => { close(); Object.assign(view.camera, { x: i + 0.5, y: j + 0.5, far: Math.min(view.camera.far, 40) }); S.look = true; };
  /** Draws the map with what is on it, with [k] dots for each of the picture's */
  const paint = (g, k) => {
    g.imageSmoothingEnabled = k < 1; g.drawImage(base, 0, 0, base.width * k, base.height * k); g.imageSmoothingEnabled = false;
    const px = i => (i + 0.5) * DOTS * k, py = j => (land.l - j - 0.5) * DOTS * k, big = Math.max(1, Math.round(k / 2));
    if (show.borders) {
      const side = 64 * DOTS * k, numbered = world || info.inGame && info.place; g.strokeStyle = 'rgba(245,184,61,.85)'; g.lineWidth = 1.5; g.beginPath();
      for (let i = 0; i <= land.w / 64; i++) { g.moveTo(i * side, 0); g.lineTo(i * side, land.l * DOTS * k); } for (let j = 0; j <= land.l / 64; j++) { g.moveTo(0, j * side); g.lineTo(land.w * DOTS * k, j * side); } g.stroke();
      if (side > 60) { g.font = '600 11px system-ui'; g.textAlign = 'left'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.85)'; g.fillStyle = '#f5b83d'; for (let i = 0; i < land.w / 64; i++) for (let j = 0; j < land.l / 64; j++) { const text = numbered ? `${left + i}, ${bottom + j}` : `Square ${i + 1}, ${j + 1}`, at = [i * side + 5, (land.l / 64 - j - 1) * side + 14]; g.strokeText(text, ...at); g.fillText(text, ...at); } }
    }
    const put = (one, x, y) => { if (one) { const w = one.width * big, l = one.height * big; g.drawImage(one, Math.round(x - w / 2), Math.round(y - l / 2), w, l); } };
    if (show.people && !world) for (const n of info.npcs) if (n.level === level && S.people.get(n.id)?.onMap !== false) { const half = (S.people.get(n.id)?.size || 1) / 2 - 0.5; put(dot, px(n.x + half), py(n.y + half)); }
    if (show.signs) for (const [i, j, one] of signs) put(one, px(i), py(j));
    if (show.names && !world) {
      g.font = '600 12px system-ui'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.85)';
      const write = (text, i, j) => { g.fillStyle = '#f5b83d'; g.beginPath(); g.arc(px(i), py(j), 3, 0, 7); g.fill(); g.strokeText(text, px(i), py(j) - 8); g.fillStyle = '#fff'; g.fillText(text, px(i), py(j) - 8); };
      if (info.start[0] === level) write('Players arrive here', info.start[1], info.start[2]);
      info.links.forEach((l, i) => { if (l.level === level) write(`Way ${i + 1}`, l.x, l.y); });
    }
  };
  const draw = () => {
    const b = canvas.getBoundingClientRect(); if (!b.width) return;
    if (canvas.width !== Math.round(b.width) || canvas.height !== Math.round(b.height)) { canvas.width = b.width; canvas.height = b.height; }
    const g = canvas.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#0d1014'; g.fillRect(0, 0, b.width, b.height);
    if (!base) { g.fillStyle = '#9aa7b4'; g.font = '14px system-ui'; g.textAlign = 'center'; g.fillText('Drawing the map…', b.width / 2, b.height / 2); return; }
    zoom ||= Math.min(b.width / base.width, b.height / base.height);
    g.setTransform(1, 0, 0, 1, Math.round(b.width / 2 - x * zoom), Math.round(b.height / 2 - y * zoom)); paint(g, zoom);
    if (!show.camera) return;
    const c = view.camera; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(c.x * DOTS * zoom, (land.l - c.y) * DOTS * zoom, 7, 0, 7); g.stroke();
  };
  const tile = e => { const b = canvas.getBoundingClientRect(); return [Math.floor(((e.clientX - b.left - b.width / 2) / zoom + x) / DOTS), land.l - 1 - Math.floor(((e.clientY - b.top - b.height / 2) / zoom + y) / DOTS)]; };
  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!base) return; if (drag) { x -= (e.clientX - drag.x) / zoom; y -= (e.clientY - drag.y) / zoom; drag.moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; draw(); } const [i, j] = tile(e); where.textContent = land.has(i, j) ? `Tile ${left * 64 + i}, ${bottom * 64 + j}. Click to go there` : ''; });
  canvas.addEventListener('pointerup', e => { const d = drag; drag = null; if (!base || !d || d.moved >= 6) return; const [i, j] = tile(e); if (land.has(i, j)) visit(i, j); });
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (!base) return; const b = canvas.getBoundingClientRect(), mx = e.clientX - b.left - b.width / 2, my = e.clientY - b.top - b.height / 2, old = zoom; zoom = Math.max(0.1, Math.min(12, zoom * Math.exp(-e.deltaY * 0.0015))); x += mx / old - mx / zoom; y += my / old - my / zoom; draw(); }, { passive: false });
  const load = async () => {
    const mine = ++last; base = null; save.disabled = true; draw();
    try {
      await S.ed.settle();
      const [whole, list, npc] = await Promise.all([call(`plan?${what}&level=${level}`).then(a => a.blob()).then(createImageBitmap), json(`signs?${what}&level=${level}`), picture(NPC_DOT)]);
      const all = await Promise.all(list.map(async ([i, j, id]) => [i, j, await signPicture(id)]));
      if (mine === last) { base = whole; dot = npc; signs = all; save.disabled = false; draw(); }
    } catch (e) { toast(e.message, 'bad'); }
  };
  const store = () => { const c = h('canvas', { width: base.width, height: base.height }); paint(c.getContext('2d'), 1); c.toBlob(b => { download(b, `${world ? `Map of ${left}, ${bottom}` : info.name}${level ? ' floor ' + level : ''}.png`); toast('The picture is in your Downloads folder', 'good'); }); };
  const tick = (key, name) => check(name, show[key], v => { show[key] = v; keep.set('bigmap', show); draw(); });
  const close = dialog(world ? 'This part of the world' : info.name, [h('.row.wrap', {}, choice([[0, 'Ground'], [1, 'Floor 1'], [2, 'Floor 2'], [3, 'Floor 3']], level, v => { level = v; load(); }), tick('signs', 'Signs'), world ? null : tick('people', 'NPCs'), world ? null : tick('names', 'Names'), tick('borders', 'Borders'), tick('camera', 'Where I am'), h('span.grow'), go), canvas, h('.row', {}, where, h('span.grow'), save)], { wide: true });
  new ResizeObserver(draw).observe(canvas); canvas.focus(); load();
}

// ----------------------------------------------------------------------------------------------------------------- the land maker

const maker = { from: 'random', kind: 'round', seed: 7, size: 40, rough: 45, low: 0, high: 48, edge: false, add: false, keep: true, only: true, soft: 1, swap: false, picture: null, name: '' };

/** From 0 to 1 for each corner of the map */
function shape(land, m) {
  const { w, l } = land, out = new Float32Array(w * l);
  if (m.from === 'picture') {
    if (!m.picture) return out;
    const c = h('canvas', { width: w, height: l }), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(m.picture, 0, 0, w, l);
    const dots = g.getImageData(0, 0, w, l).data;
    for (let x = 0; x < w; x++) for (let y = 0; y < l; y++) { const k = ((l - 1 - y) * w + x) * 4, v = (dots[k] * 0.299 + dots[k + 1] * 0.587 + dots[k + 2] * 0.114) / 255 * dots[k + 3] / 255; out[x * l + y] = m.swap ? 1 - v : v; }
    for (let n = 0; n < m.soft; n++) { const old = out.slice(), at = (x, y) => old[Math.max(0, Math.min(w - 1, x)) * l + Math.max(0, Math.min(l - 1, y))]; for (let x = 0; x < w; x++) for (let y = 0; y < l; y++) { let s = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) s += at(x + a, y + b); out[x * l + y] = s / 9; } }
  } else {
    let least = 1e9, most = -1e9;
    for (let x = 0; x < w; x++) for (let y = 0; y < l; y++) {
      let v = 0, much = 1, far = m.size;
      for (let k = 0; k < 5 && far > 1.5; k++, much *= m.rough / 100, far /= 2) { const n = noise(x / far, y / far, m.seed + k * 31); v += (m.kind === 'peaks' ? 1 - Math.abs(n) * 2 : n) * much; }
      out[x * l + y] = v; least = Math.min(least, v); most = Math.max(most, v);
    }
    for (let i = 0; i < out.length; i++) { const v = (out[i] - least) / (most - least || 1); out[i] = m.kind === 'plain' ? ease((v - 0.45) / 0.55) : m.kind === 'peaks' ? v * v : v; }
  }
  if (m.edge) { const reach = Math.min(w, l) * 0.22; for (let x = 0; x < w; x++) for (let y = 0; y < l; y++) out[x * l + y] *= ease(Math.min(x, y, w - 1 - x, l - 1 - y) / reach); }
  return out;
}

/** How much of the new land each corner takes, so that houses and water stay as they are and the land runs up to them */
function share(S, m) {
  const { land } = S, { w, l } = land, out = new Float32Array(w * l).fill(1), REACH = 7;
  if (m.keep) {
    const far = new Float32Array(w * l).fill(1e6), at = (x, y) => far[x * l + y], tile = (x, y) => { for (const i of [x, x + 1]) for (const j of [y, y + 1]) if (land.has(i, j)) far[i * l + j] = 0; };
    for (let x = 0; x < w; x++) for (let y = 0; y < l; y++) { const i = x * l + y; if (S.isWater(land.over[i]) || land.flags[i] & 4) tile(x, y); }
    for (const o of land.objects.values()) if (o.level === 0 && (o.shape < 10 || o.shape > 11 && o.shape < 22)) tile(o.x, o.y);
    for (let x = 0; x < w; x++) for (let y = 0; y < l; y++) far[x * l + y] = Math.min(at(x, y), x ? at(x - 1, y) + 1 : 1e6, y ? at(x, y - 1) + 1 : 1e6, x && y ? at(x - 1, y - 1) + 1.4 : 1e6, x && y < l - 1 ? at(x - 1, y + 1) + 1.4 : 1e6);
    for (let x = w - 1; x >= 0; x--) for (let y = l - 1; y >= 0; y--) far[x * l + y] = Math.min(at(x, y), x < w - 1 ? at(x + 1, y) + 1 : 1e6, y < l - 1 ? at(x, y + 1) + 1 : 1e6, x < w - 1 && y < l - 1 ? at(x + 1, y + 1) + 1.4 : 1e6, x < w - 1 && y ? at(x + 1, y - 1) + 1.4 : 1e6);
    for (let i = 0; i < out.length; i++) out[i] = ease(far[i] / REACH);
  }
  if (m.only && S.area) { const a = S.area; for (let x = 0; x < w; x++) for (let y = 0; y < l; y++) out[x * l + y] *= ease(Math.min(x - a.x, y - a.y, a.x + a.w - x, a.y + a.l - y) / 4); }
  return out;
}

export function landMaker(S) {
  const m = maker, { land } = S, { w, l } = land, now = new Float32Array(w * l), k = 420 / Math.max(w, l);
  for (let x = 0; x < w; x++) for (let y = 0; y < l; y++) now[x * l + y] = land.corner(0, x, y);
  const canvas = h('canvas', { width: w, height: l, style: { width: Math.round(w * k) + 'px', height: Math.round(l * k) + 'px', borderRadius: '10px', display: 'block', imageRendering: w < 200 ? 'auto' : '', background: '#11151a' } }), about = h('p.muted'), side = h('.side', { style: { width: '290px', display: 'flex', flexDirection: 'column', gap: '12px' } });
  let to = now, wait = 0;
  const work = () => {
    const s = shape(land, m), much = share(S, m), low = Math.min(m.low, m.high), high = Math.max(m.low, m.high); to = new Float32Array(w * l); let least = 1e9, most = -1e9;
    for (let i = 0; i < to.length; i++) { const v = (m.add ? now[i] : 0) + low + s[i] * (high - low); to[i] = Math.max(0, Math.min(255, now[i] + (v - now[i]) * much[i])); least = Math.min(least, to[i]); most = Math.max(most, to[i]); }
    const image = new ImageData(w, l), get = (x, y) => to[Math.max(0, Math.min(w - 1, x)) * l + Math.max(0, Math.min(l - 1, y))];
    for (let x = 0; x < w; x++) for (let y = 0; y < l; y++) {
      const i = x * l + y, own = S.colour(land.under[i], land.over[i]), rgb = own < 0 ? 0x4a4a4a : own, dx = get(x + 1, y) - get(x - 1, y), dy = get(x, y + 1) - get(x, y - 1), n = Math.hypot(dx, dy, 32), light = Math.max(0.25, (dx * 0.5 - dy * 0.5 + 32 * 0.72) / n * 1.5), rise = 0.8 + 0.5 * (to[i] - least) / Math.max(24, most - least), p = ((l - 1 - y) * w + x) * 4;
      for (let c = 0; c < 3; c++) image.data[p + c] = Math.min(255, (rgb >> 16 - c * 8 & 255) * light * rise + 14 * rise); image.data[p + 3] = 255;
    }
    canvas.getContext('2d').putImageData(image, 0, 0);
    about.textContent = m.from === 'picture' && !m.picture ? 'Choose a picture first. Black becomes the lowest land, and white the highest.' : `The land will go from ${(least / STEPS).toFixed(1)} to ${(most / STEPS).toFixed(1)} tiles high.`;
    use.disabled = m.from === 'picture' && !m.picture;
  };
  const soon = () => { cancelAnimationFrame(wait); wait = requestAnimationFrame(work); }, set = key => v => { m[key] = v; soon(); }, high = v => `${(v / STEPS).toFixed(1)} tiles`;
  const take = async f => { if (!f) return; try { m.picture = await createImageBitmap(f); m.name = f.name; m.from = 'picture'; fill(); } catch { toast('This file is not a picture', 'bad'); } };
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: e => take(e.target.files[0]) });
  const fill = () => {
    side.replaceChildren(...[choice([['random', 'Random hills'], ['picture', 'From a picture']], m.from, v => { m.from = v; fill(); }),
      ...(m.from === 'random' ? [choice([['round', 'Rolling hills'], ['peaks', 'Mountains'], ['plain', 'Plains with hills']], m.kind, set('kind')), h('button', { onclick: () => { m.seed = Math.random() * 1e6 | 0; soon(); } }, icon('turn', 17), 'Show me another one'), slider('How wide the hills are', 12, 120, 4, m.size, set('size'), v => v + ' tiles'), slider('How rough', 20, 70, 5, m.rough, set('rough'), v => v + '%')]
        : [h('button', { onclick: () => file.click() }, m.picture ? 'Another picture' : 'Choose a picture'), h('p.muted', {}, m.name || 'You can also drag one into this window. Black is low, and white is high.'), slider('Softer', 0, 8, 1, m.soft, set('soft'), v => v ? v + (v > 1 ? ' times' : ' time') : 'as it is'), check('White is low, black is high', m.swap, set('swap'))]),
      slider('Lowest', 0, 160, 2, m.low, set('low'), high), slider('Highest', 0, 254, 2, m.high, set('high'), high),
      check('Go down at the edge of the map', m.edge, set('edge')), check('Keep houses and water as they are', m.keep, set('keep')), check('Put it on top of the land that is there', m.add, set('add')), S.area ? check('Only in the area that I chose', m.only, set('only')) : null].filter(Boolean)); soon();
  };
  const use = h('button.main', { onclick: () => { cancelAnimationFrame(wait); work(); const made = to; close(); S.ed.once('Land maker', () => S.everyTile((x, y) => { const v = made[x * l + y]; if (Math.abs(v - now[x * l + y]) >= 0.5) S.ed.raise(0, x, y, v); })); toast('The land is made. Ctrl Z takes it back', 'good'); } }, 'Make this land');
  const body = h('.maker', { ondragover: e => e.preventDefault(), ondrop: e => { e.preventDefault(); take(e.dataTransfer.files[0]); } }, h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, canvas, about), side);
  const close = dialog('Land maker', [body, file, h('.row.end', {}, h('button', { onclick: () => close() }, 'No, go back'), use)]);
  body.closest('.dialog').classList.add('fit'); fill();
}

// ----------------------------------------------------------------------------------------------------------------- the caches

/** Another cache to build with, instead of the one of the server */
export async function loader(S) {
  const list = await json('caches'), path = h('input', { type: 'text', placeholder: 'Or type its folder here, such as D:\\caches\\my cache', onkeydown: e => e.key === 'Enter' && start(() => json('find?path=' + encodeURIComponent(path.value), {})) }), say = h('p.muted', { role: 'status' }), buttons = [];
  const start = async (what, words = 'Reading the cache…') => {
    for (const b of buttons) b.disabled = true; say.textContent = words;
    try { if (await what()) { say.textContent = 'Opening it…'; sessionStorage.setItem('splash', '1'); location.reload(); return; } say.textContent = ''; } catch (e) { say.textContent = e.message; toast('This cache was not opened', 'bad'); }
    for (const b of buttons) b.disabled = false;
  };
  const button = (...a) => { const b = h(...a); buttons.push(b); return b; };
  const choose = async () => { const { path: p } = await json('ask', {}); if (!p) return false; say.textContent = 'Reading the cache…'; return json('find?path=' + encodeURIComponent(p), {}); };
  return [h('p', {}, `Choose the ${REVISION} cache that you want to build with. It is only read: your maps go into a copy of it.`),
    button('button.main', { onclick: () => start(choose, 'Choose the file main_file_cache.dat2 in the window that opens.') }, icon('plus', 17), 'Load cache'), h('.row', {}, path, button('button', { onclick: () => start(() => json('find?path=' + encodeURIComponent(path.value), {})) }, 'Load')), say,
    list.length ? h('b.muted', {}, 'Used before') : null, h('.list', {}, list.map(c => { const on = c.id === S.cache?.id; return h('.row', {}, h('.grow', { style: { minWidth: 0 } }, h('b', {}, c.name), ' ', on ? h('span.badge', {}, 'Open now') : null, h('br'), h('span.muted.path', { title: c.path }, c.there ? c.path : 'It is not there any more: ' + c.path), h('br'), h('span.muted', {}, (c.maps.length === 1 ? '1 map' : `${c.maps.length} maps`) + (c.id === 'server' ? '. Here your maps go into the game itself' : ''))), on ? null : button('button', { disabled: !c.there, onclick: () => start(() => json('load?cache=' + c.id, {})) }, 'Open')); }))];
}

/** What is seen for a moment after a cache was loaded, over a town of that cache as its own small map shows it. @return what takes it away */
export function splash(S) {
  sessionStorage.removeItem('splash');
  const { catalog, cache } = S, towns = catalog.places.filter(p => /^(lumbridge|varrock|falador|edgeville|draynor village|al kharid|ardougne|camelot|canifis|burthorpe|catherby|seers' village)$/i.test(p.name.trim())), town = towns[Math.random() * towns.length | 0];
  const many = (n, one, more) => h('span', {}, h('b', {}, n.toLocaleString('en')), ' ' + (n === 1 ? one : more)), ground = h('.ground'), began = performance.now();
  const box = h('div', { id: 'splash', role: 'status', onclick: () => leave() }, ground, h('.shine'), h('.words', {}, h('.sign', { innerHTML: '<svg viewBox="0 0 32 32" width="92" height="92" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#f5b83d"/><path d="M4 25l8-13 5 7 4-5 7 11z" fill="#241a03"/></svg>' }), h('h1', {}, NAME), h('p.name', {}, cache.name), h('p.counts', {}, many(catalog.things.length, 'object', 'objects'), many(catalog.people.length, 'NPC', 'NPCs'), many(catalog.underlays.length + catalog.overlays.length, 'floor', 'floors')), h('.line', {}, h('i'))), town ? h('p.town', {}, town.name) : null);
  const show = async () => {
    if (!town) return;
    const [x, y] = [Math.max(0, (town.x >> 6) - 1), Math.max(0, (town.y >> 6) - 1)], picture = await call(`plan?x=${x}&y=${y}&w=3&h=3&level=0`).then(a => a.blob());
    const url = URL.createObjectURL(picture); ground.style.backgroundImage = `url(${url})`; ground.classList.add('on'); setTimeout(() => URL.revokeObjectURL(url), 20000);
  };
  let gone = false; const leave = () => { if (gone) return; gone = true; removeEventListener('keydown', leave); box.classList.add('off'); setTimeout(() => box.remove(), 700); };
  addEventListener('keydown', leave); document.body.append(box); show().catch(() => {});
  return () => setTimeout(leave, Math.max(0, 4200 - (performance.now() - began)));
}

/** The same in a window, to go on with another cache */
export async function caches(S) { dialog('Load cache', await loader(S)); }

/** Copies a map that was made with another cache */
export async function bringOver(S, done) {
  const list = (await json('caches')).filter(c => c.id !== S.cache.id && c.maps.length);
  const close = dialog('Bring a map over', list.length ? [h('p.muted', {}, 'This makes a copy. The map stays where it is too. An object that this cache does not have will not be seen.'), ...list.map(c => h('.group', {}, h('h3', {}, c.name), h('.list', {}, c.maps.map(m => h('.row', {}, h('span.grow', {}, m.name), h('span.muted', {}, `${m.w * 64} by ${m.h * 64}`), h('button', { onclick: async () => { try { await json(`bring?from=${c.id}&id=${m.id}`, {}); close(); toast(m.name + ' is here now', 'good'); done(); } catch (e) { toast(e.message, 'bad'); } } }, 'Copy it'))))))] : h('p.muted', {}, 'There are no maps with another cache yet.'));
}
