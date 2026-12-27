// The world map of the game, to choose a place on. The game draws it: see ClientWorldMap.java
import { json } from './land.js';
import { h, check, dialog, keep, seek } from './ui.js';

/** Dots for each tile. The game itself has 2, 3, 4 and 8; the others are to see more of it at once. */
const ZOOMS = [0.25, 0.5, 1, 2, 3, 4, 8];
/** How many tiles across the pictures are, for those dots */
const PIECE = { 1: 512, 2: 256, 3: 128, 4: 128, 8: 64 };
const EVERY = 'every', MOST = 400;

const pictures = new Map();
let areas = null, last = null;

/** A picture that is loaded when it is first asked for, or null as long as it is not there */
function picture(address, then) {
  let image = pictures.get(address);
  if (!image) {
    image = new Image(); image.onload = then; image.onerror = () => { image.broken = true; }; image.src = address;
    if (pictures.size > MOST) pictures.delete(pictures.keys().next().value);
  } else pictures.delete(address);
  pictures.set(address, image); // the ones that were not used for long are first
  return image.complete && image.naturalWidth ? image : null;
}

/** A click chooses a square, or as many as asked for */
export async function worldMap(catalog, squares, choose, act = 'Go here') {
  const [left, bottom, width, height] = catalog.world;
  // Everything that has land, as it lies in the files of the game. The game has no such map.
  const every = { id: EVERY, name: 'Every square there is', x: left * 64, y: bottom * 64, w: width * 64, h: height * 64, startX: 3222, startY: 3218, parts: [[0, left * 64, bottom * 64, (left + width) * 64 - 1, (bottom + height) * 64 - 1, left * 64, bottom * 64]] };
  if (!areas) try { areas = await json('worldareas'); } catch { areas = []; }
  const all = [...areas, every];
  for (const address of [...pictures.keys()]) if (address.startsWith('/api/plan')) pictures.delete(address); // a map could have been put in since then

  const canvas = h('canvas.world'), list = h('.places');
  let area = all[0], names = [], zoom = 2, x = 0, y = 0, at = null, pin = null, over = null, drag = null, wheel = 0, asked = false;
  let numbers = keep.get('squares', true), signs = keep.get('worldSigns', true);
  const go = h('button.main', { disabled: true, onclick: () => { close(); choose(at.i, at.j, pin); } }, act);
  const where = h('span.muted', {}, 'Click on a place, or type its name or its numbers');
  const which = h('select', { title: 'Which map', onchange: () => { open(all.find(a => String(a.id) === which.value)); find(search.value); } }, ...all.map(a => h('option', { value: a.id }, a.name)));
  const search = h('input', { type: 'search', placeholder: 'Name, or numbers: 3222 3218', oninput: e => find(e.target.value), onkeydown: e => { if (e.key === 'Enter' && at) { e.preventDefault(); go.click(); } } });

  // ----- from the tiles of the game to those of this map, and back. Caves are often put somewhere else on it.
  const partOf = (a, tx, ty, level) => a.parts.find(p => tx >= p[1] && tx <= p[3] && ty >= p[2] && ty <= p[4] && (level === undefined || p[0] === level));
  const shown = (a, tx, ty, level) => { const p = partOf(a, tx, ty, level) || partOf(a, tx, ty); return p ? [tx - p[1] + p[5], ty - p[2] + p[6], p] : null; };
  const real = (mx, my) => { const p = area.parts.find(p => mx >= p[5] && mx <= p[5] + p[3] - p[1] && my >= p[6] && my <= p[6] + p[4] - p[2]); return p ? { x: mx - p[5] + p[1], y: my - p[6] + p[2], level: p[0], part: p } : null; };

  function open(next, tx, ty) {
    if (next !== area || !names.length) { names = []; if (next !== every) json('worldnames?area=' + next.id).then(n => { if (area === next) { names = n; draw(); } }, () => {}); }
    area = next; which.value = area.id; over = null;
    const to = tx === undefined ? shown(area, area.startX, area.startY) || [area.x + area.w / 2, area.y + area.h / 2] : shown(area, tx, ty);
    [x, y] = to; if (tx === undefined) { at = pin = null; go.disabled = true; }
    draw();
  }
  /** Goes to a tile of the game, on the map that is open if it is on that */
  function show(tx, ty) { open(partOf(area, tx, ty) ? area : all.find(a => partOf(a, tx, ty)) || every, tx, ty); if (zoom < 2) zoom = 2; draw(); }

  // ----- drawing
  function draw() { if (!asked) { asked = true; requestAnimationFrame(() => { asked = false; paint(); }); } }
  function paint() {
    const b = canvas.getBoundingClientRect(); if (!b.width || !canvas.isConnected) return;
    const W = canvas.width = Math.round(b.width), H = canvas.height = Math.round(b.height), g = canvas.getContext('2d');
    const ox = Math.round(W / 2 - x * zoom), oy = Math.round(H / 2 + y * zoom), px = mx => ox + mx * zoom, py = my => oy - my * zoom;
    g.fillStyle = '#0d1014'; g.fillRect(0, 0, W, H); g.save();
    g.beginPath(); g.rect(px(area.x), py(area.y + area.h), area.w * zoom, area.h * zoom); g.clip();
    /** All pictures of a size that can be seen */
    const pieces = (tiles, address) => {
      const x0 = Math.max(area.x, -ox / zoom), x1 = Math.min(area.x + area.w, (W - ox) / zoom), y0 = Math.max(area.y, (oy - H) / zoom), y1 = Math.min(area.y + area.h, oy / zoom);
      for (let j = Math.floor(y0 / tiles); j * tiles < y1; j++) for (let i = Math.floor(x0 / tiles); i * tiles < x1; i++) { const image = picture(address(i, j), draw); if (image) g.drawImage(image, px(i * tiles), py((j + 1) * tiles), tiles * zoom, tiles * zoom); }
    };
    g.imageSmoothingQuality = 'high';
    if (area === every) {
      g.imageSmoothingEnabled = zoom < 1; const image = picture('/api/world.png', draw); if (image) g.drawImage(image, px(area.x), py(area.y + area.h), area.w * zoom, area.h * zoom);
      g.imageSmoothingEnabled = zoom < 4; if (zoom >= 2) pieces(64, (i, j) => `/api/plan?x=${i}&y=${j}&w=1&h=1&level=0`);
    } else {
      const address = (dots, tiles) => (i, j) => `/api/worldmap?area=${area.id}&x=${i * tiles}&y=${j * tiles}&tiles=${tiles}&dots=${dots}&names=${signs && dots > 1 ? 1 : 0}`;
      pieces(PIECE[1], address(1, PIECE[1])); if (zoom > 1) pieces(PIECE[zoom], address(zoom, PIECE[zoom]));
    }
    g.imageSmoothingEnabled = true;
    if (numbers) lines(g, W, H, px, py);
    if (over) box(g, over, px, py, 'rgba(255,255,255,.7)'); if (at) box(g, at, px, py, '#f5b83d');
    if (pin) { const to = shown(area, pin.x, pin.y, pin.level); if (to) { g.fillStyle = '#f5b83d'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.arc(px(to[0] + 0.5), py(to[1] + 0.5), 6, 0, 7); g.fill(); g.stroke(); } }
    g.restore();
    if (signs) words(g, W, H, px, py);
    last = { catalog, area, x, y, zoom };
  }

  /** The squares that the files of the game are cut into, at the places where this map has them */
  function lines(g, W, H, px, py) {
    const side = 64 * zoom; if (side < 16) return;
    g.font = '11px system-ui'; g.textAlign = 'left';
    for (const p of area.parts) {
      const dx = p[5] - p[1], dy = p[6] - p[2];
      const x0 = px(p[5]), y0 = py(p[6] + p[4] - p[2] + 1), wide = (p[3] - p[1] + 1) * zoom, high = (p[4] - p[2] + 1) * zoom;
      if (x0 > W || y0 > H || x0 + wide < 0 || y0 + high < 0) continue;
      g.save(); g.beginPath(); g.rect(x0, y0, wide, high); g.clip();
      g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 1; g.beginPath();
      for (let i = p[1] >> 6; i <= p[3] >> 6; i++) for (let j = p[2] >> 6; j <= p[4] >> 6; j++) {
        const a = px(i * 64 + dx), c = py(j * 64 + 64 + dy); if (a > W || c > H || a + side < 0 || c + side < 0) continue;
        g.rect(a + 0.5, c + 0.5, side, side);
      }
      g.stroke();
      if (side >= 64) {
        g.fillStyle = `rgba(255,255,255,${side < 192 ? 0.5 : 0.85})`; g.strokeStyle = `rgba(0,0,0,${side < 192 ? 0.35 : 0.75})`; g.lineWidth = 2.5;
        for (let i = p[1] >> 6; i <= p[3] >> 6; i++) for (let j = p[2] >> 6; j <= p[4] >> 6; j++) {
          const a = Math.max(px(i * 64 + dx), x0), c = Math.max(py(j * 64 + 64 + dy), y0); if (a > W || c > H || a + side < 0 || c + side < 0) continue;
          (side < 192 ? [`${i}, ${j}`] : [`${i}, ${j}`, `X ${i * 64}`, `Y ${j * 64}`, `# ${i * 256 + j}`]).forEach((line, k) => { g.strokeText(line, a + 4, c + 13 + k * 13); g.fillText(line, a + 4, c + 13 + k * 13); });
        }
      }
      g.restore();
    }
  }
  function box(g, { i, j, part }, px, py, colour) {
    const x0 = px(i * 64 - part[1] + part[5]), y0 = py((j + squares[1]) * 64 - part[2] + part[6]);
    g.strokeStyle = colour; g.lineWidth = 2; g.strokeRect(x0, y0, 64 * squares[0] * zoom, 64 * squares[1] * zoom);
  }
  /** From further away than the game goes, only the names of towns and lands. Closer by they are in the pictures. */
  function words(g, W, H, px, py) {
    if (area !== every && zoom > 1) return;
    const taken = [], put = (text, mx, my, size, colour) => {
      const a = px(mx), c = py(my); if (a < 0 || c < 0 || a > W || c > H) return;
      g.font = `bold ${size}px Arial, sans-serif`; const half = g.measureText(text).width / 2 + 3;
      if (taken.some(t => Math.abs(t[0] - a) < t[2] + half && Math.abs(t[1] - c) < (t[3] + size) / 2 + 2)) return;
      taken.push([a, c, half, size]); g.fillStyle = '#000'; g.fillText(text, a + 1, c + 1); g.fillStyle = colour; g.fillText(text, a, c);
    };
    g.textAlign = 'center';
    if (area === every) { if (zoom >= 0.5) for (const p of catalog.places) put(p.name, p.x, p.y, 12, '#fff'); return; }
    for (const size of zoom < 0.5 ? [2] : zoom < 1 ? [2, 1] : [2, 1, 0]) for (const n of names) if (n.size === size) put(n.text, n.x, n.y, [11, 12, 14][size], '#' + n.colour.toString(16).padStart(6, '0'));
  }

  // ----- choosing
  const about = s => `Square ${s.i}, ${s.j}  ·  number ${s.i * 256 + s.j}  ·  tiles ${s.i * 64}, ${s.j * 64} to ${(s.i + squares[0]) * 64 - 1}, ${(s.j + squares[1]) * 64 - 1}`;
  const under = e => { const b = canvas.getBoundingClientRect(), r = real(Math.floor((e.clientX - b.left - b.width / 2) / zoom + x), Math.floor((b.top + b.height / 2 - e.clientY) / zoom + y)); return r && { i: r.x >> 6, j: r.y >> 6, part: r.part }; };
  function pick(to, name, spot) { at = to; pin = spot || null; go.disabled = false; where.textContent = (name ? name + '  ·  ' : '') + about(to); draw(); }
  function pickTile(tx, ty, name, spot) { show(tx, ty); pick({ i: tx >> 6, j: ty >> 6, part: partOf(area, tx, ty) }, name, spot); }

  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (drag) { x -= (e.clientX - drag.x) / zoom; y += (e.clientY - drag.y) / zoom; drag.moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; stay(); }
    else { over = under(e); if (!at) where.textContent = over ? about(over) : 'There is nothing here'; }
    draw();
  });
  canvas.addEventListener('pointerup', e => { if (drag && drag.moved < 6) { const to = under(e); if (to) pick(to); } drag = null; });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('pointerleave', () => { over = null; draw(); });
  canvas.addEventListener('dblclick', e => { if (under(e)) go.click(); });
  const stay = () => { x = Math.max(area.x, Math.min(area.x + area.w, x)); y = Math.max(area.y, Math.min(area.y + area.h, y)); };
  /** One step nearer or further, around a point of the picture */
  function step(way, mx = 0, my = 0) { const old = zoom; zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + way))]; x += mx / old - mx / zoom; y -= my / old - my / zoom; stay(); draw(); }
  canvas.addEventListener('wheel', e => {
    e.preventDefault(); if (Math.sign(wheel) !== Math.sign(e.deltaY)) wheel = 0; wheel += e.deltaMode ? e.deltaY * 33 : e.deltaY; if (Math.abs(wheel) < 60) return;
    const b = canvas.getBoundingClientRect(); step(wheel < 0 ? 1 : -1, e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2); wheel = 0;
  }, { passive: false });

  function find(text) {
    const t = text.trim().toLowerCase(), spot = seek(t);
    if (spot) {
      const i = spot.x >> 6, j = spot.y >> 6, there = i >= left && j >= bottom && i < left + width && j < bottom + height;
      list.replaceChildren(h('p.muted', {}, there ? spot.square ? `Square ${i}, ${j}. Press Enter to go there.` : `Tile ${spot.x}, ${spot.y}${spot.level ? ', floor ' + spot.level : ''}. Press Enter to go there.` : 'The world does not go that far.'));
      if (there) pickTile(spot.x, spot.y, spot.square ? '' : `Tile ${spot.x}, ${spot.y}`, spot.square ? null : spot);
      return;
    }
    const found = catalog.places.filter(p => t ? p.name.toLowerCase().includes(t) : area === every || partOf(area, p.x, p.y)).slice(0, 200);
    list.replaceChildren(...found.length ? found.map(p => h('button.place', { onclick: () => pickTile(p.x, p.y, p.name) }, p.name)) : [h('p.muted', {}, t ? 'No place has that name' : 'This map has no names')]);
  }

  const close = dialog('Choose a place in the game', h('.worldbox', {},
    h('.side', {}, areas.length ? which : null, search, list, areas.length ? check('Names and signs', signs, v => { signs = v; keep.set('worldSigns', v); draw(); }) : null, check('Lines and numbers', numbers, v => { numbers = v; keep.set('squares', v); draw(); })),
    h('.worldpane', {}, canvas, h('.zoom', {}, h('button', { title: 'Closer', onclick: () => step(1) }, '+'), h('button', { title: 'Further away', onclick: () => step(-1) }, '−'))),
    h('.row', {}, where, h('span.grow'), go)), { wide: true });
  if (last?.catalog === catalog && all.some(a => a.id === last.area.id)) { const from = last; open(all.find(a => a.id === from.area.id)); ({ x, y, zoom } = from); } else open(area);
  find(''); new ResizeObserver(draw).observe(canvas);
}
