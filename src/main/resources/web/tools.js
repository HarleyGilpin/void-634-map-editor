// What can be done to a map. Each tool has a panel, and hears what the mouse and the keys do over the map.
import { ALL, BLOCKED, BRIDGE, LEVELS, Land, MIXES, STEPS, binary, doubles, drop, groundOf, hills, json, kindOf, lift, mixed, nearUnder, openPiece, place, size, smooth, turn, within } from './land.js';
import { download, landMaker, named } from './windows.js';
import { $, Gallery, ask, check, choice, css, dialog, h, icon, keep, slider, swatch, toast, turner } from './ui.js';
import { signImage } from './small.js';
import { worldMap } from './world.js';
import { IN_TILE, clear, colourOf, inRoom, lights, mask, tileOf } from './lamps.js';
import { SKY } from './view.js';

export const SIDES = ['north', 'north east', 'east', 'south east', 'south', 'south west', 'west', 'north west'];
export const SHAPES = { 0: 'Wall', 1: 'Wall corner, slanted', 2: 'Whole corner', 3: 'Corner post', 4: 'On a wall', 5: 'On a wall, further out', 6: 'On a slanted wall', 7: 'On a slanted wall, inside', 8: 'On a slanted wall, both', 9: 'Slanted wall', 10: 'Standing', 11: 'Standing, turned a bit', 12: 'Roof slope', 13: 'Roof slope, slanted', 14: 'Roof, slanted part', 15: 'Roof corner, inside', 16: 'Roof corner, outside', 17: 'Flat roof', 18: 'Roof edge', 19: 'Roof edge, slanted', 20: 'Roof edge corner', 21: 'Roof edge post', 22: 'On the ground' };

// The part of a tile that each shape of a floor covers, measured from what the client draws. Each number is a row of 8 dots, from the north down.
/** What players can do with an object, besides looking at it */
const uses = t => t ? t.options.filter(o => o && o !== 'Examine') : [];

const COVER = [[255, 255, 255, 255, 255, 255, 255, 255], [0, 128, 192, 224, 240, 248, 252, 254], [240, 224, 224, 192, 192, 128, 128, 0], [15, 7, 7, 3, 3, 1, 1, 0], [15, 31, 31, 63, 63, 127, 127, 255], [240, 248, 248, 252, 252, 254, 254, 255],
  [240, 240, 240, 240, 240, 240, 240, 240], [0, 0, 0, 0, 0, 128, 192, 224], [255, 255, 255, 255, 255, 127, 63, 31], [254, 248, 224, 192, 192, 128, 128, 0], [1, 7, 31, 63, 63, 127, 127, 255], [0, 0, 0, 0, 0, 0, 124, 254]];

export const SOFT = [[48, 'Grass'], [47, 'Bright grass'], [22, 'Swamp'], [64, 'Dirt'], [61, 'Sand'], [25, 'Snow'], [54, 'Rock'], [148, 'Cave']];
export const HARD = [[111, 'Water'], [113, 'Swamp water'], [77, 'Path'], [84, 'Paving'], [55, 'Tiles'], [202, 'Cave stone'], [36, 'Black'], [41, 'Hole']];

const tiles = v => v + (v === 1 ? ' tile' : ' tiles');

/** The tiles in a brush of so many tiles across */
function under(land, at, across, square) {
  const list = [], r = across / 2, odd = across & 1, cx = odd ? at.x + 0.5 : Math.round(at.fx), cy = odd ? at.y + 0.5 : Math.round(at.fy);
  for (let x = Math.floor(cx - r); x <= cx + r; x++) for (let y = Math.floor(cy - r); y <= cy + r; y++) {
    const dx = Math.abs(x + 0.5 - cx), dy = Math.abs(y + 0.5 - cy);
    if (land.has(x, y) && (square ? Math.max(dx, dy) < r : Math.hypot(dx, dy) <= r)) list.push([x, y]);
  }
  return { list, cx, cy, r };
}
function between(a, b, step, what) {
  if (!a) return what(b);
  const n = Math.max(1, Math.ceil(Math.hypot(b.fx - a.fx, b.fy - a.fy) / step));
  for (let i = 1; i <= n; i++) { const fx = a.fx + (b.fx - a.fx) * i / n, fy = a.fy + (b.fy - a.fy) * i / n; what({ fx, fy, x: Math.floor(fx), y: Math.floor(fy) }); }
}

export function makeTools(S) {
  const { view } = S, T = {};
  const things = () => S.things;
  const title = (name, ...more) => h('h2', {}, name, h('span.grow'), ...more);
  const refresh = () => S.panel();
  const nameOf = id => S.things.get(id)?.name || 'Object ' + id;
  /** What somebody who builds with an object wants to know */
  const facts = (t, shape) => {
    const wall = shape < 4 || shape === 9, stands = shape === 10 || shape === 11, blocks = t.solid && (stands || wall && shape !== 1 && shape !== 3), options = uses(t);
    const list = [['Walking', h('span' + (blocks ? '.no' : '.yes'), {}, blocks ? wall ? 'Stops players at this side' : 'Stands in the way' : 'Players walk through it')], ['Size', `${t.width} by ${t.length} ${t.width * t.length === 1 ? 'tile' : 'tiles'}`],
      ['Players can', options.length ? options.join(', ') : 'Only look at it'], t.moves ? ['Moves', 'Yes, it has an animation'] : null, t.hidden ? ['Looks', 'Nobody can see it'] : t.side === 3 ? ['Looks', 'Nothing, or it is all black'] : t.side ? ['Looks', 'A wall with one side. From behind you look through it'] : null, ['In the game', t.uses > 1 ? `${t.uses.toLocaleString('en')} times` : t.uses ? 'Once' : 'Never'], ['Number', t.id]];
    return h('dl.facts', {}, list.filter(Boolean).flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]));
  };
  /** The object under the mouse that somebody means who clicks at a ladder: also between its rungs, and a bit beside it */
  const aimed = () => {
    const at = (x, y) => S.land.objects.get(view.pick(S.mouse.x + x, S.mouse.y + y)), usable = o => o && uses(S.things.get(o.id)).length, first = at(0, 0); if (usable(first)) return first;
    for (const far of [6, 13, 20]) for (let k = 0; k < 8; k++) { const o = at(Math.cos(k * Math.PI / 4) * far, Math.sin(k * Math.PI / 4) * far); if (usable(o)) return o; }
    return first;
  };
  const larger = (t, shape) => dialog(t.name || 'Object ' + t.id, [turner(S, t.id, shape, 516, 340), facts(t, shape), values(t)]);
  /** All that the cache says of an object, with the names that the client has for it */
  const values = t => {
    const rows = h('tbody'), find = h('input', { type: 'search', placeholder: 'Find a value…', oninput: () => fill() }); let all = null;
    const fill = () => { const text = find.value.trim().toLowerCase(); const some = all.filter(v => !text || v.join(' ').toLowerCase().includes(text)); rows.replaceChildren(...some.length ? some.map(([name, value]) => h('tr', {}, h('th', {}, name), h('td', {}, value))) : [h('tr', {}, h('td', {}, 'No value has that in it'))]); };
    return h('details.values', { ontoggle: async e => { if (!e.target.open || all) return; try { all = await json('values?id=' + t.id); fill(); } catch (error) { toast(error.message, 'bad'); } } }, h('summary', {}, 'All its values in the cache'), find, h('table', {}, rows));
  };
  /** A height as a number, and in words */
  const inTiles = v => `${(v / STEPS).toFixed(1)} tiles`;
  const heightBox = (value, change) => { const out = h('span.muted', {}, inTiles(value)); return h('.row', {}, h('input', { type: 'number', min: 0, max: 1000, step: 1, value, 'aria-label': 'Height', style: { width: '96px' }, oninput: e => { const v = Math.max(0, Math.min(1000, Math.round(+e.target.value) || 0)); out.textContent = inTiles(v); change(v); } }), out); };
  const group = (name, ...inside) => h('div.group', {}, name ? h('h3', {}, name) : null, inside);

  // ================================================================================================================= choosing
  T.select = {
    name: 'Choose', icon: 'select', pick: true, chosen: new Set(), drag: null, tile: null,
    hint: () => T.select.chosen.size ? [['Drag', 'move'], ['R', 'turn'], ['Del', 'remove'], ['Ctrl C', 'copy']] : S.area ? [['Ctrl C', 'copy'], ['Del', 'remove objects']] : [['Click', 'choose an object or a tile'], ['Drag on the ground', 'choose an area'], ['Shift', 'choose more']],
    objects() { return [...this.chosen].map(n => S.land.objects.get(n)).filter(Boolean); },
    mark() { this.chosen = new Set(this.objects().map(o => o.n)); view.setMarks([...this.chosen]); },
    stop() { this.chosen.clear(); view.setMarks([]); S.area = view.area = null; view.ghosts = []; this.drag = this.tile = null; },
    down(e, at) {
      this.tile = null;
      // In the world of the game there is only an area to choose, also where a house stands
      const n = S.back ? 0 : view.pick(S.mouse.x, S.mouse.y);
      if (n >= 0x80000000) { S.use('people'); return T.people.down(e, at); }
      if (n) {
        S.area = view.area = null;
        if (e.shiftKey) this.chosen.has(n) ? this.chosen.delete(n) : this.chosen.add(n);
        else if (!this.chosen.has(n)) this.chosen = new Set([n]);
        this.drag = at && { from: at, move: [0, 0] };
      } else { this.chosen.clear(); S.area = view.area = null; this.drag = at?.inside ? { from: at, area: true } : null; }
      this.mark(); refresh();
    },
    move(at) {
      const d = this.drag;
      if (!d || !at) return;
      if (d.area) {
        const x = Math.max(0, Math.min(d.from.x, at.x)), y = Math.max(0, Math.min(d.from.y, at.y)), x2 = Math.min(S.land.w - 1, Math.max(d.from.x, at.x)), y2 = Math.min(S.land.l - 1, Math.max(d.from.y, at.y));
        if (x !== x2 || y !== y2 || S.area) S.area = view.area = { x, y, w: x2 - x + 1, l: y2 - y + 1 };
      } else {
        d.move = this.within(at.x - d.from.x, at.y - d.from.y);
        const [dx, dy] = d.move;
        view.ghosts = dx || dy ? this.objects().slice(0, 300).map(o => S.ghost(o, o.x + dx, o.y + dy)) : [];
      }
    },
    up() { const d = this.drag; this.drag = null; view.ghosts = []; if (d?.area && !S.area && !S.back) this.look(d.from); if (d?.move && (d.move[0] || d.move[1])) this.shift(...d.move); refresh(); },
    /** Tells about one tile */
    look(at) { this.chosen.clear(); view.setMarks([]); S.area = null; this.tile = { x: at.x, y: at.y }; view.area = { ...this.tile, w: 1, l: 1 }; },
    one(n) { this.tile = null; S.area = view.area = null; this.chosen = new Set([n]); this.mark(); refresh(); },
    /** How far all that is chosen can go together before some of it would leave the map */
    within(dx, dy, up = 0, list = this.objects()) {
      const fit = (by, key, most) => { let low = Infinity, high = -Infinity; for (const o of list) { low = Math.min(low, o[key]); high = Math.max(high, o[key]); } return Math.max(-low, Math.min(most - 1 - high, by)); };
      return [fit(dx, 'x', S.land.w), fit(dy, 'y', S.land.l), fit(up, 'level', LEVELS)];
    },
    /** Puts objects somewhere else, with the ways that begin at them */
    place(list) {
      const ways = new Map();
      for (const o of list) { const old = S.land.objects.get(o.n); if (old && uses(S.things.get(o.id)).length) ways.set([old.level, old.x, old.y].join(), o); S.ed.add(o); }
      if (S.info.links.some(l => ways.has([l.level, l.x, l.y].join()))) S.ed.put('links', S.info.links.map(l => { const o = ways.get([l.level, l.x, l.y].join()); return o ? { ...l, level: o.level, x: o.x, y: o.y } : l; }));
    },
    shift(...by) { const list = this.objects(); if (!list.length) return; const [dx, dy, up] = this.within(...by, list); if (dx || dy || up) S.ed.once('Move', () => this.place(list.map(o => ({ ...o, x: o.x + dx, y: o.y + dy, level: o.level + up })))); this.mark(); },
    turn(by = 1) {
      const list = this.objects(); if (!list.length) return;
      S.ed.once('Turn', () => {
        if (list.length === 1) return S.ed.add({ ...list[0], rot: list[0].rot + by & 3 });
        // Together they turn around their middle
        const box = this.box(list); let piece = { w: box.w, l: box.l, tiles: new Array(LEVELS * box.w * box.l * 4).fill(0), high: new Array(LEVELS * (box.w + 1) * (box.l + 1)).fill(0), npcs: [], objects: list.map(o => ({ ...o, x: o.x - box.x, y: o.y - box.y })) };
        for (let i = 0; i < by; i++) piece = turn(piece, things());
        if (piece.w > S.land.w || piece.l > S.land.l) return toast('Turned like this, it does not fit on the map', 'bad');
        const x = box.x + Math.trunc((box.w - piece.w) / 2), y = box.y + Math.trunc((box.l - piece.l) / 2), there = piece.objects.map(o => ({ ...o, x: o.x + x, y: o.y + y })), [dx, dy] = this.within(0, 0, 0, there);
        this.place(there.map(o => ({ ...o, x: o.x + dx, y: o.y + dy })));
      });
      this.mark(); refresh();
    },
    box(list) { let x = 1e9, y = 1e9, x2 = 0, y2 = 0; for (const o of list) { const [w, l] = size(S.things.get(o.id), o.shape, o.rot); x = Math.min(x, o.x); y = Math.min(y, o.y); x2 = Math.max(x2, o.x + w); y2 = Math.max(y2, o.y + l); } return { x, y, w: x2 - x, l: y2 - y }; },
    inArea() { const a = S.area; return a ? [...S.land.objects.values()].filter(o => o.x >= a.x && o.y >= a.y && o.x < a.x + a.w && o.y < a.y + a.l) : []; },
    /** @param all also the floors */
    clear(which, all) {
      const on = level => this.on === undefined || this.on < 0 || this.on === level;
      const a = S.area, list = this.inArea().filter(o => on(o.level) && which(o)), has = n => on(n.level) && n.x >= a.x && n.y >= a.y && n.x < a.x + a.w && n.y < a.y + a.l, people = all ? S.info.npcs.filter(has).length : 0;
      // The ground becomes what there is most of around it
      const count = new Map(); if (all) for (let x = a.x - 1; x <= a.x + a.w; x++) for (let y = a.y - 1; y <= a.y + a.l; y++) if (S.land.has(x, y)) { const u = S.land.under[S.land.at(0, x, y)]; if (u) count.set(u, (count.get(u) || 0) + 1); }
      const ground = [...count].sort((p, q) => q[1] - p[1])[0]?.[0] ?? 49;
      S.ed.once('Clear', () => { list.forEach(o => S.ed.remove(o.n)); if (people) S.ed.put('npcs', S.info.npcs.filter(n => !has(n))); if (all) for (let level = 0; level < LEVELS; level++) if (on(level)) for (let x = a.x; x < a.x + a.w; x++) for (let y = a.y; y < a.y + a.l; y++) S.ed.set(S.land.at(level, x, y), level ? 0 : ground, 0, 0, 0); if (all) { const gone = new Set(within(S.info.lamps, a.x, a.y, a.w, a.l).filter(o => on(o.level))); if (gone.size) S.ed.put('lamps', S.info.lamps.filter(l => !gone.has(l))); } });
      toast(all ? 'Cleared. Ctrl Z brings it back' : list.length ? `Removed ${list.length} objects. Ctrl Z brings them back` : 'There is nothing like that in this area'); refresh();
    },
    /** Takes one thing away from the tiles of the area, and leaves the rest of them */
    clearTiles(what) {
      const a = S.area, { land, ed } = S; let n = 0;
      ed.once('Clear', () => { for (let level = 0; level < LEVELS; level++) if (this.on === undefined || this.on < 0 || this.on === level) {
        if (what === 'heights') { for (let x = a.x; x <= a.x + a.w; x++) for (let y = a.y; y <= a.y + a.l; y++) if (land.has(x, y)) { ed.set(land.at(level, x, y), undefined, undefined, undefined, undefined, level ? 30 : 0); n++; } continue; }
        for (let x = a.x; x < a.x + a.w; x++) for (let y = a.y; y < a.y + a.l; y++) {
          const i = land.at(level, x, y);
          // Water cannot be walked on, and what is under it can
          if (what === 'over' && land.over[i]) { ed.set(i, land.under[i] || (level ? undefined : nearUnder(land, level, x, y)), 0, 0, S.isWater(land.over[i]) ? land.flags[i] & ~BLOCKED : undefined); n++; }
          if (what === 'under' && land.under[i]) { ed.set(i, 0); n++; }
          if (what === 'flags' && land.flags[i]) { ed.set(i, undefined, undefined, undefined, 0); n++; }
        }
      } });
      toast(n ? 'Cleared. Ctrl Z brings it back' : 'There is nothing like that in this area'); refresh();
    },
    remove() { const list = this.chosen.size ? this.objects() : this.inArea(); S.ed.once('Remove', () => list.forEach(o => S.ed.remove(o.n))); this.mark(); if (list.length) toast(list.length === 1 ? 'Removed. Ctrl Z brings it back' : `Removed ${list.length} objects. Ctrl Z brings them back`); refresh(); },
    copy() {
      if (S.area) return lift(S.land, S.area.x, S.area.y, S.area.w, S.area.l, S.info.npcs, S.info.lamps);
      const list = this.objects(); if (!list.length) return null;
      const b = this.box(list), piece = lift(S.land, b.x, b.y, Math.min(b.w, S.land.w - b.x), Math.min(b.l, S.land.l - b.y));
      piece.objects = list.map(o => ({ id: o.id, shape: o.shape, rot: o.rot, level: o.level, x: o.x - b.x, y: o.y - b.y })); piece.only = 'objects';
      return piece;
    },
    key(e) {
      const step = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 0], PageUp: [0, 0, 1], PageDown: [0, 0, -1] }[e.key];
      if (step && this.chosen.size) { this.shift(...step); refresh(); return true; }
      if (e.key === 'Delete' || e.key === 'Backspace') { this.remove(); return true; }
      if (e.key.toLowerCase() === 'r' && !e.ctrlKey) { this.turn(e.shiftKey ? 3 : 1); return true; }
      if (e.ctrlKey && 'cxd'.includes(e.key.toLowerCase())) { const p = this.copy(); if (p) { if (e.key.toLowerCase() === 'x') this.remove(); T.pieces.hold(p); } return true; }
    },
    panel() {
      const list = this.objects(), act = (name, i, what, cls = '') => h('button' + cls, { onclick: what }, icon(i, 17), name);
      if (list.length) {
        const o = list[0], t = S.things.get(o.id), one = list.length === 1;
        return [title(one ? nameOf(o.id) : `${list.length} objects`), one ? h('p.muted', {}, `Tile ${o.x}, ${o.y} · turned ${o.rot * 90}°`) : null,
          one && t ? [turner(S, t.id, o.shape, 300, 170), facts(t, o.shape)] : null,
          one && t?.shapes.length > 1 ? group('Shape', h('select', { onchange: e => { S.ed.once('Shape', () => S.ed.add({ ...o, shape: +e.target.value })); refresh(); } }, t.shapes.map(s => h('option', { value: s, selected: s === o.shape }, SHAPES[s])))) : null,
          h('.row.wrap', {}, act('Turn', 'turn', () => this.turn()), act('Copy', 'copy', () => T.pieces.hold(this.copy())), act('Remove', 'trash', () => this.remove())),
          group('Move by one tile', h('.row.wrap', {}, [['West', -1, 0, 0], ['East', 1, 0, 0], ['North', 0, 1, 0], ['South', 0, -1, 0], ['Up a floor', 0, 0, 1], ['Down a floor', 0, 0, -1]].map(([n, ...by]) => h('button', { onclick: () => { this.shift(...by); refresh(); } }, n)))),
          one ? group('More of these', h('button', { onclick: () => { T.objects.take(o); S.use('objects'); } }, icon('plus', 17), 'Place more'), h('button', { onclick: () => { this.chosen = new Set([...S.land.objects.values()].filter(x => x.id === o.id).map(x => x.n)); this.mark(); refresh(); } }, `Choose all ${[...S.land.objects.values()].filter(x => x.id === o.id).length} on this map`)) : null,
          one && uses(t).length ? h('p.muted', {}, 'Players can: ' + uses(t).join(', ')) : null];
      }
      if (S.area) return [title('An area'), h('p.muted', {}, `${S.area.w} by ${S.area.l} tiles, ${this.inArea().length} objects`), act('Copy it', 'copy', () => T.pieces.hold(this.copy()), '.main'),
        act('Keep it under "Pieces"', 'star', () => T.pieces.save(this.copy())), act('Make a list of its objects', 'objects', () => { const all = new Map(this.inArea().map(o => [o.id, [o.id, o.shape]])); if (!all.size) return toast('There are no objects in this area', 'bad'); T.objects.newList([...all.values()].slice(0, 500), `All ${all.size} kinds of objects in this area, to build with them again.`); }), group('Clear', choice([[-1, 'On all floors'], [S.level, `Only on ${S.level ? 'floor ' + S.level : 'the ground'}`]], this.on = this.on === undefined || this.on < 0 ? -1 : S.level, v => { this.on = v; }),
          h('.row.wrap', {}, [['Everything', () => true, true], ['All objects', () => true], ['Walls', o => kindOf(o.shape) === 'walls'], ['On walls', o => kindOf(o.shape) === 'deco'], ['Things', o => o.shape === 10 || o.shape === 11], ['Roofs', o => o.shape > 11 && o.shape < 22], ['On the ground', o => o.shape === 22]].map(([name, which, all]) => h('button', { onclick: () => this.clear(which, all) }, name))),
          h('.row.wrap', {}, [['over', 'Paths and water', 'The soft ground under them stays'], ['under', 'Soft ground', 'Leaves a hole where there is no path or water'], ['heights', 'Heights', 'Back to flat land, and floors at their usual height'], ['flags', 'Blocked tiles', 'With all other marks of a tile, such as where a roof hides']].map(([what, name, title]) => h('button', { title, onclick: () => this.clearTiles(what) }, name)))),
        group('Height', heightBox(this.high ??= S.land.corner(S.level, S.area.x, S.area.y), v => { this.high = v; }), h('button', { onclick: () => { const a = S.area; S.ed.once('Height', () => { for (let x = a.x; x <= a.x + a.w; x++) for (let y = a.y; y <= a.y + a.l; y++) if (S.land.has(x, y)) S.ed.raise(S.level, x, y, this.high); }); } }, icon('high', 17), 'Set all of it to this height')),
        act('Make it level', 'land', () => { const a = S.area; S.ed.once('Level', () => { let sum = 0, n = 0; for (let x = a.x; x <= a.x + a.w; x++) for (let y = a.y; y <= a.y + a.l; y++) { sum += S.land.corner(0, x, y); n++; } for (let x = a.x; x <= a.x + a.w; x++) for (let y = a.y; y <= a.y + a.l; y++) if (S.land.has(x, y)) S.ed.raise(0, x, y, sum / n); }); })];
      if (this.tile && S.land.has(this.tile.x, this.tile.y)) return this.aboutTile(this.tile);
      return [title('Choose'), h('p.muted', {}, 'Click on an object to move, turn or remove it. Hold Shift to choose more. Click on the ground to see what is on a tile, or drag over it to choose an area.'), this.aboutMap()];
    },
    aboutTile({ x, y }) {
      const { land, info } = S, level = S.level, i = land.at(level, x, y), soft = S.floors.soft.get(land.under[i] - 1), hard = S.floors.hard.get(land.over[i] - 1), above = land.flags[land.at(1, x, y)] & BRIDGE;
      const over = o => { const [w, l] = size(S.things.get(o.id), o.shape, o.rot); return o.x <= x && o.y <= y && o.x + w > x && o.y + l > y; }, list = [...land.objects.values()].filter(over).sort((a, b) => a.level - b.level), people = info.npcs.map((n, k) => ({ n, k })).filter(({ n }) => n.x === x && n.y === y);
      const floor = (f, form) => h('span.row', {}, h('span.chip', {}, swatch(f, view)), form >> 2 ? `Number ${f.id}, a part of the tile` : `Number ${f.id}`);
      const stops = land.walls(level, S.things)[x * land.l + y], from = above ? level + 1 : level, why = [];
      if (from < LEVELS && land.flags[from * land.area + i % land.area] & BLOCKED) why.push(S.isWater(land.over[i]) ? 'it is water' : 'the tile is blocked');
      for (const o of list) if ((above ? o.level - 1 : o.level) === level && o.shape >= 9 && o.shape <= 11 && S.things.get(o.id)?.solid) why.push(`${nameOf(o.id)} stands there`);
      const sides = ['west', 'north', 'east', 'south'].filter((_, k) => stops & 2 << k), walk = stops & 1 || why.length ? h('span.no', {}, `No${why.length ? ': ' + why.join(', and ') : ''}`) : h('span.yes', {}, sides.length === 4 ? 'Yes, but there is a wall at all four sides' : sides.length ? `Yes, but not through the ${sides.join(' and ')} side` : 'Yes');
      const flags = land.flags[i], place = info.place, high = land.corner(level, x, y);
      const rows = [['Soft ground', soft ? floor(soft, 0) : 'None'], ['Path or water', hard ? floor(hard, land.form[i]) : 'None'], ['Height', `${high} (${inTiles(high)})`], ['Players walk here', level && !soft && !hard && !above ? 'There is no floor here' : walk],
        flags & 4 ? ['Under a roof', 'Yes, what is above hides'] : null, above ? ['Bridge', 'Yes, players walk on floor 1 here'] : null, place ? ['In the game', `Tile ${place[0] * 64 + x}, ${place[1] * 64 + y}`] : null].filter(Boolean);
      const entry = (name, more, what) => h('button.pickmap', { onclick: what }, h('span.grow', {}, name), h('span.muted', {}, more)), on = l => l ? `floor ${l}` : 'ground floor';
      const lamps = within(info.lamps, x, y, 1, 1).length, ways = info.links.filter(l => l.x === x && l.y === y), start = info.start[1] === x && info.start[2] === y;
      return [title(`Tile ${x}, ${y}`, h('button.quiet', { title: 'Back to the whole map', 'aria-label': 'Back to the whole map', onclick: () => { this.tile = null; view.area = null; refresh(); } }, '×')), h('p.muted', {}, level ? `On floor ${level}. The buttons at the top show the other floors.` : 'On the ground. The buttons at the top show the other floors.'),
        h('dl.facts', {}, rows.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])),
        group('On this tile', list.length || people.length || lamps || ways.length || start ? h('.list', {}, list.map(o => entry(S.signs.has(o.id) && !S.things.get(o.id)?.name ? 'Sign of the small map' : nameOf(o.id), `${SHAPES[o.shape]}, ${on(o.level)}`, () => this.one(o.n))), people.map(({ n, k }) => entry(S.people.get(n.id)?.name || 'NPC ' + n.id, `NPC, ${on(n.level)}`, () => { S.use('people'); T.people.chosen = k; refresh(); })),
          ways.map(l => entry('A way', on(l.level), () => S.use('travel'))), start ? entry('Players arrive here', on(info.start[0]), () => S.use('travel')) : null, lamps ? entry(lamps === 1 ? 'A lamp' : `${lamps} lamps`, '', () => S.use('lamps')) : null) : h('p.muted', {}, 'Nothing stands here.'))];
    },
    /** The map as a whole: how large it is, and what is on it */
    aboutMap() {
      const { land, info } = S, all = [...land.objects.values()], number = n => n.toLocaleString('en'), twice = doubles(land), place = info.place;
      const rows = [['Size', `${land.w} by ${land.l} tiles`], ['Objects', number(all.length)], ['Kinds of objects', number(new Set(all.map(o => o.id)).size)], ['NPCs', number(info.npcs.length)], ['Lamps', number(info.lamps.length)], ['Ways', number(info.links.length)], ['Small map signs', number(all.filter(o => S.signs.has(o.id)).length)],
        ['In the game', info.inGame && place ? `From tile ${place[0] * 64}, ${place[1] * 64} to ${place[0] * 64 + land.w - 1}, ${place[1] * 64 + land.l - 1}` : info.inGame ? 'It gets another place there with the next "Put in game"' : 'Not yet']];
      const side = name => { const long = name === 'west' || name === 'east' ? land.w : land.l; return h('.side.' + name, {}, h('button', { title: `64 more tiles to the ${name}`, 'aria-label': `Make the map larger to the ${name}`, disabled: long >= 256, onclick: () => S.resize(name, 1) }, icon('plus', 15)), h('button', { title: `Take 64 tiles off the ${name}`, 'aria-label': `Take the ${name} side off`, disabled: long <= 64, onclick: () => S.resize(name, -1) }, icon('minus', 15))); };
      return [group('This map', h('dl.facts', {}, rows.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]))),
        group('Larger or smaller', h('.sides', {}, side('north'), side('west'), h('.middle', {}, `${land.w / 64} by ${land.l / 64}`, h('span.muted', {}, 'squares')), side('east'), side('south')), h('p.muted', {}, 'A square is 64 by 64 tiles, and a map can be 4 by 4 of them. New ground goes on from the edge. For a place copied from the game, + can also bring the real land beside it.')),
        group('Twice on the same spot', twice.length ? [h('p', {}, twice.length === 1 ? 'One object lies exactly on another one that is the same.' : `${number(twice.length)} objects lie exactly on another one that is the same.`), h('.row.wrap', {}, h('button', { onclick: () => { this.chosen = new Set(twice); this.mark(); const o = land.objects.get(twice[0]); Object.assign(view.camera, { x: o.x + 0.5, y: o.y + 0.5 }); refresh(); } }, icon('eye', 17), 'Show them'), h('button', { onclick: () => { S.ed.once('Doubles', () => twice.forEach(n => S.ed.remove(n))); toast('Removed, and one of each stays. Ctrl Z brings them back'); refresh(); } }, icon('trash', 17), 'Remove the extra ones'))] : h('p.muted', {}, 'No object is there twice.'))];
    },
  };

  // ================================================================================================================= the land
  const LAND = [['raise', 'Raise'], ['lower', 'Lower'], ['smooth', 'Smooth'], ['flat', 'Flatten'], ['set', 'Exact height'], ['rough', 'Hills'], ['ramp', 'Ramp']];
  T.land = {
    name: 'Land', icon: 'land', across: 9, power: 40, way: 'raise', goal: 16, square: false, sum: null, brush: true,
    hint: () => T.land.way === 'ramp' ? [['Drag', 'from the start of the ramp to its end']] : T.land.way === 'set' ? [['Drag', 'give the land this height'], ['Alt click', 'take a height from the map']] : [['Hold', LAND.find(w => w[0] === T.land.way)[1].toLowerCase()], ['Shift', 'the opposite'], ['[ ]', 'size']],
    hover(at) { view.brush = at && { x: Math.round(at.fx), y: Math.round(at.fy), r: this.across / 2, soft: 0.3, square: this.square }; },
    down(e, at) { if (!at) return; if (e.altKey) { this.goal = S.land.corner(S.level, Math.round(at.fx), Math.round(at.fy)); this.way = 'set'; toast('Height ' + this.goal); return refresh(); } S.ed.begin('Land'); this.sum = new Map(); this.level0 = S.land.corner(S.level, Math.round(at.fx), Math.round(at.fy)); this.from = this.last = at; do this.seed = Math.random() * 1e6 | 0; while (hills(Math.round(at.fx) * 2, Math.round(at.fy) * 2, this.seed) < 0.25); this.tick(0.05, at, e.shiftKey); },
    corners(at, what) {
      const cx = Math.round(at.fx), cy = Math.round(at.fy), r = this.across / 2;
      for (let x = Math.ceil(cx - r); x <= cx + r; x++) for (let y = Math.ceil(cy - r); y <= cy + r; y++) {
        const far = (this.square ? Math.max(Math.abs(x - cx), Math.abs(y - cy)) : Math.hypot(x - cx, y - cy)) / (r + 0.001);
        if (far <= 1 && S.land.has(x, y)) what(x, y, r <= 1 ? 1 : (this.square ? Math.min(1, (1 - far) * 2 + 0.2) : 0.5 + 0.5 * Math.cos(far * Math.PI)));
      }
    },
    tick(dt, at, other) {
      if (!this.sum || !at || this.way === 'ramp') return;
      const { land, ed, level } = S, next = [];
      const way = other ? { raise: 'lower', lower: 'raise' }[this.way] || this.way : this.way, k = this.power / 100;
      this.corners(at, (x, y, w) => {
        const i = x * land.l + y, now = this.sum.get(i) ?? land.corner(level, x, y);
        let to = now;
        if (way === 'set') to = this.goal; else if (way === 'raise') to += w * k * dt * 60; else if (way === 'lower') to -= w * k * dt * 60;
        else if (way === 'flat') to += (this.level0 - now) * Math.min(1, w * k * dt * 25);
        else if (way === 'rough') to += hills(x * 2, y * 2, this.seed) * w * k * dt * 60;
        else { let s = 0, n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { s += this.sum.get((x + a) * land.l + y + b) ?? land.corner(level, x + a, y + b); n++; } to += (s / n - now) * Math.min(1, w * k * dt * 25); }
        next.push([x, y, i, to]);
      });
      if (way === 'lower' && next.length && next.every(([x, y]) => !land.corner(level, x, y))) toast('It cannot go lower. Raise the land around it first');
      for (const [x, y, i, to] of next) { this.sum.set(i, Math.max(0, Math.min(255 * (level + 1), to))); ed.raise(level, x, y, to); }
    },
    /** An exact height is also given to what a quick mouse jumps over */
    move(at) { if (this.way !== 'set' || !this.sum || !at) return; between(this.last, at, Math.max(0.5, this.across / 4), p => this.tick(0, p)); this.last = at; },
    always() { if (view.tall && this.ends) { const text = [`Lowest ${Math.round((view.lowest || 0) * STEPS)}`, `Highest ${Math.round((view.highest || 0) * STEPS)}`]; if (this.ends.textContent !== text.join('')) this.ends.replaceChildren(h('span.grow', {}, text[0]), h('span', {}, text[1])); } },
    up(e, at) {
      if (this.sum && this.way === 'ramp' && at) {
        const a = this.from, dx = at.fx - a.fx, dy = at.fy - a.fy, len = Math.hypot(dx, dy), r = this.across / 2, { land, ed, level } = S;
        const h1 = land.corner(level, Math.round(a.fx), Math.round(a.fy)), h2 = land.corner(level, Math.round(at.fx), Math.round(at.fy));
        if (len > 0.5) for (let x = Math.floor(Math.min(a.fx, at.fx) - r); x <= Math.max(a.fx, at.fx) + r; x++) for (let y = Math.floor(Math.min(a.fy, at.fy) - r); y <= Math.max(a.fy, at.fy) + r; y++) {
          if (!land.has(x, y)) continue;
          const t = ((x - a.fx) * dx + (y - a.fy) * dy) / len / len, off = Math.abs((x - a.fx) * dy - (y - a.fy) * dx) / len;
          if (t >= -0.02 && t <= 1.02 && off <= r) ed.raise(level, x, y, h1 + (h2 - h1) * Math.max(0, Math.min(1, t)));
        }
      }
      this.sum = null; S.ed.end();
    },
    panel() {
      return [title('Land'), choice(LAND, this.way, v => { this.way = v; refresh(); }), slider('Size', 1, 40, 1, this.across, v => { this.across = v; }, tiles), this.way === 'set' ? group('Height', heightBox(this.goal, v => { this.goal = v; }), h('p.muted', {}, 'The height under the mouse is shown at the bottom right of the map. 16 is as high as a tile is wide.')) : null, this.way !== 'ramp' && this.way !== 'set' ? slider('Strength', 5, 100, 5, this.power, v => { this.power = v; }) : null,
        choice([[false, 'Round'], [true, 'Square']], this.square, v => { this.square = v; }),
        check('Show heights in colours', view.tall, v => { if (v !== view.tall) S.tall(); }),
        view.tall ? h('div', {}, h('.scale'), this.ends = h('.row')) : null,
        group('The whole map', h('button', { title: 'Random hills and mountains, or land from a black and white picture', onclick: () => landMaker(S) }, icon('land', 18), 'Land maker'), h('.row.wrap', {},
          h('button', { onclick: () => S.ed.once('Smooth', () => { const l = S.land, old = new Float32Array(l.area); S.everyTile((x, y) => { let s = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) s += l.corner(S.level, x + a, y + b); old[x * l.l + y] = s / 9; }); S.everyTile((x, y) => S.ed.raise(S.level, x, y, old[x * l.l + y])); }) }, 'Smooth all'),
          h('button', { onclick: () => S.ed.once('Flat', () => S.everyTile((x, y) => S.ed.raise(S.level, x, y, S.level * 30))) }, 'Make flat')))];
    },
  };

  // ================================================================================================================= floors
  T.paint = {
    name: 'Floors', icon: 'paint', across: 3, square: false, hard: false, id: 48, way: 'brush', edge: 'smooth', shape: 1, rot: 0, brush: true, all: false, only: false, colour: '', mix: null, own: keep.get('grounds', []), more: false,
    /** What is pinned: numbers of floors with and without an edge, and grounds. The usual floors are, until someone chooses other ones. */
    pins: { soft: SOFT.map(([id]) => id), hard: HARD.map(([id]) => id), grounds: keep.get('grounds', []).map(m => m.tip), ...keep.get('pins', {}) },
    isPinned(kind, key) { return this.pins[kind].includes(key); },
    pin(kind, key, tile) {
      const all = tile.closest('.every'), before = tile.getBoundingClientRect().top;
      this.pins[kind] = this.isPinned(kind, key) ? this.pins[kind].filter(k => k !== key) : [...this.pins[kind], key]; keep.set('pins', this.pins); refresh();
      // The list above has become longer or shorter. What was clicked in the long list stays under the mouse
      const now = all && document.querySelector(`.every [data-key="${key}"]`); if (now) $('#panel').scrollTop += now.getBoundingClientRect().top - before;
    },
    /** A button with a pin in its corner */
    tile(kind, key, button, name) {
      const on = this.isPinned(kind, key), tile = h('.tile', { 'data-key': key }, button, h('button.pin' + (on ? '.pinned' : ''), { title: on ? 'Unpin: take it away from the top' : 'Pin: keep it at the top', 'aria-label': `${on ? 'Unpin' : 'Pin'} ${name}`, onclick: () => this.pin(kind, key, tile) }, icon('pin', 14)));
      return tile;
    },
    groundKey: m => m.own ? m.tip : m.name,
    /** All grounds, the pinned ones first */
    mixes() { const all = [...this.own, ...MIXES].filter(m => m.floors.every(([id]) => S.floors.soft.has(id))), on = m => this.isPinned('grounds', this.groundKey(m)); return [...all.filter(on), ...all.filter(m => !on(m))]; },
    /** The nine first ones, or more if more are pinned, with the one that is chosen */
    fewMixes() {
      const all = this.mixes(), pinned = all.filter(m => this.isPinned('grounds', this.groundKey(m))).length, few = all.slice(0, Math.max(9, pinned));
      if (this.mix && !few.includes(this.mix) && all.includes(this.mix)) { if (few.length > pinned) few.pop(); few.push(this.mix); }
      return few;
    },
    /** The number and one more of the soft floor that goes on a tile */
    soil(x, y) { return (this.mix ? mixed(this.mix, x, y) : this.id) + 1; },
    hint: () => [['Drag', 'paint'], ['Alt click', 'take a floor from the map'], ['[ ]', 'size'], ...(T.paint.edge === 'shape' ? [['R', 'turn the shape']] : [])],
    hover(at) { if (!at) { view.brush = null; return; } const n = this.way === 'fill' ? 1 : this.across, u = under(S.land, at, n, this.square); view.brush = { x: u.cx, y: u.cy, r: n / 2, square: this.square || n < 2 }; },
    down(e, at) {
      if (!at?.inside) return;
      if (e.altKey) return this.take(at);
      if (!S.floors[this.hard ? 'hard' : 'soft'].has(this.id)) return;
      const i = S.land.at(S.level, at.x, at.y); this.over = this.only ? [S.land.under[i], S.land.over[i]] : null;
      S.ed.begin('Floor');
      if (this.way === 'fill') { this.flood(at); S.ed.end(); return; }
      this.last = null; this.on = true; this.move(at);
    },
    take(at) { const i = S.land.at(S.level, at.x, at.y), o = S.land.over[i], u = S.land.under[i]; if (o) { this.hard = true; this.id = o - 1; } else if (u) { this.hard = false; this.mix = null; this.id = u - 1; } refresh(); toast('Floor taken'); },
    move(at) { if (!this.on || !at) return; between(this.last, at, Math.max(0.5, this.across / 4), p => this.lay(under(S.land, p, this.across, this.square).list)); this.last = at; },
    up() { this.on = false; this.last = null; S.ed.end(); },
    /** Lays the floor on tiles. Deep water cannot be walked on, and dry land can. */
    lay(tiles) {
      const { land, ed, level } = S, touched = new Set(), first = this.over;
      if (first) tiles = tiles.filter(([x, y]) => { const i = land.at(level, x, y); return land.over[i] === first[1] && (first[1] || land.under[i] === first[0]); });
      for (const [x, y] of tiles) {
        const i = land.at(level, x, y), old = land.over[i], wet = S.isWater(old) && land.form[i] < 4;
        if (this.hard) {
          const over = this.id + 1, water = S.isWater(over);
          if (this.edge === 'shape' && this.shape) ed.set(i, land.under[i] || nearUnder(land, level, x, y), over, this.shape * 4 + this.rot, wet && !water ? land.flags[i] & ~BLOCKED : undefined);
          else ed.set(i, undefined, over, old === over && land.form[i] < 8 && this.edge === 'smooth' ? undefined : 0, water ? land.flags[i] | BLOCKED : wet ? land.flags[i] & ~BLOCKED : undefined);
          if (old && old !== over) touched.add(old);
        } else { ed.set(i, this.soil(x, y), 0, 0, wet ? land.flags[i] & ~BLOCKED : undefined); if (old) touched.add(old); }
      }
      if (this.edge === 'smooth') { if (this.hard) smooth(ed, level, tiles, this.id + 1); for (const over of touched) smooth(ed, level, tiles, over); }
      if (level === 0) this.dry(tiles);
    },
    /** The corner of a shore can be stood on */
    dry(tiles) { const { land, ed } = S; for (const [cx, cy] of tiles) for (const [x, y] of [[cx, cy], [cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) if (land.has(x, y)) { const i = land.at(0, x, y); if (S.isWater(land.over[i])) ed.set(i, undefined, undefined, undefined, land.flags[i] | BLOCKED); } },
    flood(at) {
      const { land, level } = S, first = land.at(level, at.x, at.y), u = land.under[first], o = land.over[first], seen = new Set([first]), line = [[at.x, at.y]];
      for (let k = 0; k < line.length; k++) { const [x, y] = line[k]; for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (land.has(a, b)) { const i = land.at(level, a, b); if (!seen.has(i) && land.over[i] === o && (o || land.under[i] === u)) { seen.add(i); line.push([a, b]); } } }
      this.lay(line);
      if (this.hard) return;
      // The ground under water and paths colours what is beside it too. What touches another soft floor belongs to that one
      const beside = (x, y) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) => land.has(a, b)), soft = new Set(this.mix ? this.mix.floors.map(([id]) => id + 1) : [this.id + 1]);
      const other = (x, y) => beside(x, y).some(([a, b]) => { const i = land.at(level, a, b); return !land.over[i] && land.under[i] && !soft.has(land.under[i]); });
      for (let k = 0, ring = line, done = new Set(); k < 8 && ring.length; k++) {
        const next = [];
        for (const [x, y] of ring) for (const [a, b] of beside(x, y)) { const i = land.at(level, a, b); if (!land.over[i] || done.has(i) || other(a, b)) continue; done.add(i); S.ed.set(i, this.soil(a, b)); next.push([a, b]); }
        ring = next;
      }
    },
    key(e) { if (e.key.toLowerCase() === 'r' && !e.ctrlKey) { this.rot = this.rot + (e.shiftKey ? 3 : 1) & 3; refresh(); return true; } },
    button(floor, name) { return this.tile(this.hard ? 'hard' : 'soft', floor.id, h('button' + (floor.id === this.id && (this.hard || !this.mix) ? '.on' : ''), { title: `${name || 'Floor'} (number ${floor.id})`, onclick: () => { this.mix = null; this.id = floor.id; keep.set('floor', [this.hard, this.id]); refresh(); } }, swatch(floor, view), name ? h('span', {}, name) : null), name || 'floor ' + floor.id); },
    /** Lays the mix on all soft ground of the level, also on that under paths and water, since it colours what is beside them. Those stay themselves. */
    mixAll() {
      const { land, ed, level } = S; let n = 0;
      ed.once('Mix of floors', () => S.everyTile((x, y) => { const i = land.at(level, x, y); if (land.under[i]) { n++; ed.set(i, this.soil(x, y)); } }));
      if (!n) return toast('There is no soft ground on this floor', 'bad');
      toast(`The whole map has the ground "${this.mix.name}" now. Ctrl Z brings the old ground back`, 'good');
    },
    /** Counts the ground of a square of the game and keeps it as a mix */
    takeGround() {
      worldMap(S.catalog, [1, 1], async (x, y, spot) => {
        try {
          const g = groundOf(new Land(await binary(`land?x=${x}&y=${y}&w=1&h=1`)));
          if (!g.floors.length) return toast('There is no soft ground there, only floors with an edge', 'bad');
          const near = S.catalog.places.filter(p => !p.name.startsWith('Start of ')).map(p => [Math.hypot(p.x - (spot?.x ?? x * 64 + 32), p.y - (spot?.y ?? y * 64 + 32)), p.name]).sort((a, b) => a[0] - b[0])[0], name = near && near[0] < 64 ? 'Near ' + near[1] : `${x}, ${y}`;
          this.mix = { name, tip: `As in square ${x}, ${y} of the game`, same: g.same, floors: g.floors, own: true };
          this.own = [this.mix, ...this.own.filter(m => m.tip !== this.mix.tip)].slice(0, 12); keep.set('grounds', this.own); if (!this.isPinned('grounds', this.mix.tip)) { this.pins.grounds = [...this.pins.grounds, this.mix.tip]; keep.set('pins', this.pins); } this.hard = false; refresh();
          toast(`${name}: ${g.floors.length === 1 ? 'one floor' : g.floors.length + ' floors mixed'}`, 'good');
        } catch (e) { toast(e.message, 'bad'); }
      }, 'Take this ground');
    },
    mixButton(mix) {
      const c = h('canvas', { width: 28, height: 18 }), g = c.getContext('2d'); for (let x = 0; x < 28; x++) for (let y = 0; y < 18; y++) { g.fillStyle = css(S.floors.soft.get(mixed(mix, x, y))?.rgb || 0); g.fillRect(x, y, 1, 1); }
      return this.tile('grounds', this.groundKey(mix), h('button' + (this.mix === mix ? '.on' : ''), { title: mix.tip, onclick: () => { this.mix = mix; refresh(); } }, c, h('span', {}, mix.name)), mix.name);
    },
    panel() {
      const kind = this.hard ? 'hard' : 'soft', map = S.floors[kind], usual = this.hard ? HARD : SOFT, names = new Map(usual), pinned = this.pins[kind].filter(id => map.has(id));
      const list = [...map.values()].filter(f => !this.colour || S.colourName(f.seen) === this.colour).sort((a, b) => b.uses - a.uses), shown = this.all ? list : list.slice(0, 48);
      const cover = s => { const c = h('canvas', { width: 32, height: 32 }), g = c.getContext('2d'); g.fillStyle = '#4b5865'; g.fillRect(0, 0, 32, 32); g.translate(16, 16); g.rotate(this.rot * Math.PI / 2); g.fillStyle = '#f5b83d'; COVER[s].forEach((row, y) => { for (let x = 0; x < 8; x++) if (row & 128 >> x) g.fillRect(x * 4 - 16, y * 4 - 16, 4.2, 4.2); }); c.style.width = '100%'; return c; };
      return [title('Floors'), choice([[false, 'Soft ground', 'Runs into the ground beside it'], [true, 'Paths and water', 'Has a clear edge']], this.hard, v => { this.hard = v; this.id = (v ? HARD : SOFT)[0][0]; this.colour = ''; refresh(); }),
        choice([['brush', 'Brush'], ['fill', 'Fill']], this.way, v => { this.way = v; refresh(); }), this.way === 'brush' ? slider('Size', 1, 30, 1, this.across, v => { this.across = v; }, tiles) : null,
        this.way === 'brush' ? choice([[false, 'Round'], [true, 'Square']], this.square, v => { this.square = v; }) : null,
        this.way === 'brush' ? check('Only over the floor where I begin', this.only, v => { this.only = v; }) : null,
        group('Pinned', pinned.length ? h('.floors.named', {}, pinned.map(id => this.button(map.get(id), names.get(id) || 'Number ' + id))) : [h('p.muted', {}, 'Nothing is pinned. Point at a floor below and press its pin to keep it here.'), h('button', { onclick: () => { this.pins[kind] = usual.map(([id]) => id); keep.set('pins', this.pins); refresh(); } }, 'Bring the usual ones back')]),
        this.hard ? null : group('Ground like in the game', h('.floors.named.mixes', {}, (this.more ? this.mixes() : this.fewMixes()).map(m => this.mixButton(m))),
          h('button', { onclick: () => { this.more = !this.more; refresh(); } }, this.more ? 'Show fewer' : `Show all ${this.mixes().length}`), h('button', { title: 'Any square of the game: its floors are counted and mixed in the same way', onclick: () => this.takeGround() }, icon('flat'), 'Ground of another place'),
          this.mix?.own ? h('button', { onclick: () => { this.own = this.own.filter(m => m !== this.mix); keep.set('grounds', this.own); this.mix = null; refresh(); } }, `Take ${this.mix.name} off this list`) : null,
          this.mix ? h('button.main', { title: 'All soft ground of this level. Paths, water and other floors with an edge stay as they are', onclick: () => this.mixAll() }, 'Use it for the whole map') : null),
        this.hard ? group('Edges', choice([['smooth', 'Smooth'], ['square', 'Square'], ['shape', 'My shape']], this.edge, v => { this.edge = v; refresh(); }), this.edge === 'shape' ? h('.shapes', {}, COVER.map((_, s) => h('button' + (s === this.shape ? '.on' : ''), { 'aria-label': 'Shape ' + s, onclick: () => { this.shape = s; refresh(); } }, cover(s)))) : null) : null,
        group('All floors of the game', choice([['', 'All'], ...['Green', 'Brown', 'Yellow', 'Grey', 'Dark', 'White', 'Red', 'Blue'].map(c => [c, c])], this.colour, v => { this.colour = v; refresh(); }, '.chips'), h('.floors.every', {}, shown.map(f => this.button(f))), list.length > 48 ? h('button', { onclick: () => { this.all = !this.all; refresh(); } }, this.all ? 'Show fewer' : `Show all ${list.length}`) : null)];
    },
  };

  // ================================================================================================================= objects
  const KINDS = [['', 'All'], ['tree', 'Trees'], ['plant', 'Plants'], ['rock', 'Rocks'], ['wall', 'Walls'], ['both', 'Walls with two sides'], ['door', 'Doors'], ['deco', 'On walls'], ['roof', 'Roofs'], ['home', 'Furniture'], ['light', 'Lights'], ['ladder', 'Stairs'], ['shop', 'Bank & craft'], ['ground', 'On the ground'], ['mine', 'Recent']];
  const WORDS = { tree: /tree|^oak|willow|maple|^yew|evergreen|\bpine\b|^palm|mahogany|teak/i, plant: /plant|flower|bush|fern|grass|daisies|tulip|hedge|vine|leaves|mushroom|fungus|cactus|wheat|cabbage|potato|reeds|bullrush|roots?$/i, rock: /rock|boulder|stone(?!.*table)|stalagmite|stalactite|crystal|ore|rubble/i, home: /chair|table|bed|shelf|shelves|bookcase|stool|bench|crate|barrel|chest|drawer|wardrobe|sack|box|rug|desk|throne|cabinet|pot\b|bucket/i, light: /torch|lamp|candle|lantern|fire|brazier|light/i, ladder: /ladder|stair|trapdoor|portal|entrance|exit|cave|tunnel|rope/i, shop: /bank|anvil|furnace|altar|range|stove|cook|loom|wheel|well|fountain|counter|stall|deposit/i };
  const RECENT = keep.get('recent', []);
  T.objects = {
    name: 'Objects', icon: 'objects', id: 1276, shape: 10, rot: 0, way: 'one', kind: '', text: '', random: true, density: 30, across: 8, mix: [], around: false, pick: true, brush: true, floor: true, roofless: true,
    hint: () => ({ one: [['Click', 'place'], ['R', 'turn'], ['Ctrl click', 'remove'], ['Alt click', 'take an object from the map']], spray: [['Drag', 'spray'], ['Ctrl drag', 'rub out'], ['[ ]', 'size']], room: [['Drag', 'a room with these walls']], line: [['Drag', 'a line of walls'], ['R', 'turn it around']] })[T.objects.way],
    thing() { return S.things.get(this.id); },
    take(o) { this.id = o.id; this.shape = o.shape; this.rot = o.rot; this.kind = ''; this.text = ''; },
    choose(t) { this.id = t.id; this.shape = this.list()?.objects.find(o => o[0] === t.id)?.[1] ?? t.shape; if (this.way !== 'one' && !(t.shapes.includes(0)) && (this.way === 'room' || this.way === 'line')) this.way = 'one'; const at = RECENT.indexOf(t.id); if (at >= 0) RECENT.splice(at, 1); RECENT.unshift(t.id); RECENT.length = Math.min(RECENT.length, 60); keep.set('recent', RECENT); refresh(); },
    at(at) { const [w, l] = size(this.thing(), this.shape, this.rot); return [Math.floor(at.fx - (w - 1) / 2), Math.floor(at.fy - (l - 1) / 2)]; },
    hover(at, e) {
      if (this.from && this.way !== 'spray') return; // the walls that are being drawn stay in sight
      view.brush = null; view.ghosts = []; view.hover = 0;
      if (!at) return;
      if (e?.ctrlKey || e?.altKey) { if (this.way === 'spray' && e.ctrlKey) view.brush = { x: at.fx, y: at.fy, r: this.across / 2 }; else view.hover = view.pick(S.mouse.x, S.mouse.y); return; }
      if (this.way === 'spray') view.brush = { x: at.fx, y: at.fy, r: this.across / 2 };
      else if (this.way === 'one' && at.inside) { const [x, y] = this.at(at); view.ghosts = [{ ...S.ghost({ id: this.id, shape: this.shape, rot: this.rot, level: S.level }, x, y), bad: !S.land.has(x, y) }]; }
      else if (this.way !== 'one' && !this.from) view.area = at.inside ? { x: at.x, y: at.y, w: 1, l: 1 } : null;
    },
    down(e, at) {
      if (!at) return;
      if (e.altKey) { const o = S.land.objects.get(view.pick(S.mouse.x, S.mouse.y)); if (o) { this.take(o); refresh(); toast(nameOf(o.id)); } return; }
      if (e.ctrlKey && this.way !== 'spray') { const n = view.pick(S.mouse.x, S.mouse.y); if (n && n < 0x80000000) S.ed.once('Remove', () => S.ed.remove(n)); return; }
      S.reveal(this.way === 'room' || this.way === 'line' ? 0 : this.shape);
      if (this.way === 'one') { if (at.inside) { this.one(at); } return; }
      this.from = at;
      if (this.way === 'spray') { S.ed.begin(e.ctrlKey ? 'Rub out' : 'Spray'); this.rub = e.ctrlKey; this.last = null; this.move(at); }
    },
    one(at) {
      const [x, y] = this.at(at);
      if (!S.land.has(x, y)) return toast('That is over the edge of the map', 'bad');
      S.ed.once('Place', () => this.set(x, y, this.shape, this.rot));
      if (this.random && this.shape === 10 && this.kind !== 'home') this.rot = Math.random() * 4 | 0;
    },
    /** Puts an object down in the place of one that cannot stay there with it */
    set(x, y, shape, rot, id = this.id) {
      const mine = place(shape);
      for (const o of S.land.on(S.level, x, y)) if (place(o.shape) === mine && (mine !== 2 || o.id === id)) S.ed.remove(o.n);
      return S.ed.add({ id, shape, rot, level: S.level, x, y });
    },
    move(at) {
      if (!this.from || !at) return;
      if (this.way === 'spray') between(this.last, at, this.across / 3, p => this.spray(p)), this.last = at;
      else { let { x, y } = this.from, x2 = Math.max(0, Math.min(S.land.w - 1, at.x)), y2 = Math.max(0, Math.min(S.land.l - 1, at.y)); if (this.way === 'line') Math.abs(x2 - x) >= Math.abs(y2 - y) ? y2 = y : x2 = x; view.area = { x: Math.min(x, x2), y: Math.min(y, y2), w: Math.abs(x2 - x) + 1, l: Math.abs(y2 - y) + 1 }; this.up2 = at.fy > this.from.fy; this.right = at.fx > this.from.fx; this.show(); }
    },
    spray(at) {
      const { land } = S, { list } = under(land, at, this.across, false);
      if (this.rub) { for (const [x, y] of list) for (const o of land.on(S.level, x, y)) if (o.shape >= 9) S.ed.remove(o.n); return; }
      const some = this.mix.length ? this.mix : [{ id: this.id, shape: this.shape }], apart = Math.max(...some.map(o => Math.max(...size(S.things.get(o.id), o.shape, 0)))), chance = this.density / 100 / (apart * apart) * 0.35;
      for (const [x, y] of list) {
        const { id, shape } = some[Math.random() * some.length | 0], [w, l] = size(S.things.get(id), shape, 0);
        if (Math.random() > chance || !land.has(x + w - 1, y + l - 1)) continue;
        let free = true;
        for (let i = x - 2; i < x + w && free; i++) for (let j = y - 2; j < y + l && free; j++) for (const o of land.on(S.level, i, j)) { const [a, b] = size(S.things.get(o.id), o.shape, o.rot); if (o.shape !== 22 && i + a > x && j + b > y) { free = false; break; } }
        for (let i = 0; i < w && free; i++) for (let j = 0; j < l && free; j++) { const t = land.at(S.level, x + i, y + j); if (S.isWater(land.over[t]) || land.flags[t] & BLOCKED) free = false; }
        if (free) S.ed.add({ id, shape, rot: this.random ? Math.random() * 4 | 0 : this.rot, level: S.level, x, y });
      }
    },
    up() {
      const a = view.area, from = this.from; this.from = null;
      if (this.way === 'spray') return S.ed.end();
      if (!from || !a) return;
      const has = s => this.thing().shapes.includes(s);
      if (!has(0)) { toast('Choose a wall first', 'bad'); view.area = null; return; }
      const walls = this.walls(a), out = walls.some(p => !S.land.has(p.x, p.y));
      if (this.way === 'line') S.ed.once('Wall', () => walls.forEach(p => this.set(p.x, p.y, p.shape, p.rot, p.id)));
      else if (a.w < 2 || a.l < 2) toast('A room needs at least 2 by 2 tiles', 'bad');
      else if (out) toast('This wall has one side, so it stands around the room. Leave one tile free at the edge of the map', 'bad');
      else S.ed.once('Room', () => {
        const { land } = S, cut = new Map(walls.filter(p => p.shape === 9).map(p => [land.at(S.level, p.x, p.y), p.rot]));
        for (const p of walls) this.set(p.x, p.y, p.shape, p.rot, p.id);
        for (let x = a.x; x < a.x + a.w; x++) for (let y = a.y; y < a.y + a.l; y++) {
          // A slanted wall goes through the middle of its tile, and the floor goes up to it
          const i = land.at(S.level, x, y), slant = cut.get(i), floor = this.floor && T.paint.hard;
          S.ed.set(i, undefined, floor ? T.paint.id + 1 : undefined, floor ? slant === undefined ? 0 : 4 + (slant + 3 & 3) : undefined, this.roofless ? land.flags[i] | 4 : undefined);
        }
      });
      view.area = null; view.ghosts = [];
    },
    /**
     * The walls of a line or a room, the way the game builds them. A wall that can be seen from both sides, or from its own tile, stands on the tiles of the
     * room, and one that can only be seen from outside its tile, as in a cave, on those around it. The corners are what the game mostly has there.
     */
    walls(a) {
      const t = this.thing(), list = [], x2 = a.x + a.w - 1, y2 = a.y + a.l - 1, wall = (x, y, rot) => list.push({ id: t.id, shape: 0, x, y, rot }), own = shape => t.shapes.includes(shape) ? [t.id, shape] : null;
      if (this.way === 'line') {
        const rot = (a.w >= a.l ? this.up2 ? 1 : 3 : this.right ? 2 : 0) + (this.around ? 2 : 0) & 3;
        for (let i = 0; i < a.w; i++) for (let j = 0; j < a.l; j++) wall(a.x + i, a.y + j, rot);
        return list;
      }
      const corner = ([id, shape], x, y, rot) => list.push({ id, shape, x, y, rot }), there = c => c && S.things.has(c[0]) && S.things.get(c[0]).hidden === t.hidden ? c : null; // never a corner that nobody can see
      if (t.side === 1) {
        for (let y = a.y; y <= y2; y++) wall(a.x - 1, y, 2), wall(x2 + 1, y, 0);
        for (let x = a.x; x <= x2; x++) wall(x, y2 + 1, 3), wall(x, a.y - 1, 1);
        const c = own(1) || there(t.outer) || own(3);
        if (c) corner(c, x2 + 1, a.y - 1, 0), corner(c, a.x - 1, a.y - 1, 1), corner(c, a.x - 1, y2 + 1, 2), corner(c, x2 + 1, y2 + 1, 3);
        return list;
      }
      for (let y = a.y + 1; y < y2; y++) wall(a.x, y, 0), wall(x2, y, 2);
      for (let x = a.x + 1; x < x2; x++) wall(x, y2, 1), wall(x, a.y, 3);
      const c = own(2) || there(t.inner) || own(9);
      [[a.x, y2], [x2, y2], [x2, a.y], [a.x, a.y]].forEach(([x, y], rot) => {
        if (c) return corner(c, x, y, rot);
        // The game has no corner of this wall. A tile holds one wall, so the second one stands on the tile outside, at the same side of the room
        wall(x, y, rot); const [i, j] = [[0, 1], [1, 0], [0, -1], [-1, 0]][rot]; if (S.land.has(x + i, y + j)) wall(x + i, y + j, rot + 3 & 3);
      });
      return list;
    },
    /** What the line or the room will look like */
    show() { const a = view.area; view.ghosts = !a || !this.thing().shapes.includes(0) || this.way === 'room' && (a.w < 2 || a.l < 2) ? [] : this.walls(a).slice(0, 700).map(p => ({ ...S.ghost({ ...p, level: S.level }, p.x, p.y), bad: !S.land.has(p.x, p.y) })); },
    stop() { view.ghosts = []; view.area = null; this.from = null; },
    key(e) { if (e.key.toLowerCase() === 'r' && !e.ctrlKey && this.way === 'line') { this.around = !this.around; if (this.from) this.show(); else toast('The wall looks to the other side now'); return true; } if (e.key.toLowerCase() === 'r' && !e.ctrlKey) { this.rot = this.rot + (e.shiftKey ? 3 : 1) & 3; S.moved(); return true; } },
    /** A list of the owner, if one is open */
    list() { return this.kind.startsWith('list:') ? S.lists.find(l => l.name === this.kind.slice(5)) : null; },
    async keepLists(next, kind = this.kind) {
      const before = S.lists; S.lists = next; this.kind = kind; this.filled = null; refresh();
      try { await json('lists', next.map(l => ({ name: l.name, objects: l.objects }))); } catch (e) { S.lists = before; this.filled = null; if (kind.startsWith('list:') && !this.list()) this.kind = ''; toast(e.message, 'bad'); refresh(); }
    },
    async newList(objects, words) {
      const name = await named('New list', '', 'Make it', words || 'Put the objects that you use most in a list, such as "My castle".'); if (!name) return;
      if (S.lists.some(l => l.name.toLowerCase() === name.toLowerCase())) return toast('There is a list with this name already', 'bad');
      await this.keepLists([...S.lists, { name, objects }], 'list:' + name); if (S.tool !== this) S.use('objects'); toast(`"${name}" is under Objects`, 'good');
    },
    /** A small window under its button that says in which lists the object is */
    lists(button) {
      if ($('.pop')) return $('.pop').remove();
      const b = button.getBoundingClientRect(), id = this.id, box = h('.pop', { style: { top: b.bottom + 6 + 'px', right: '14px' } }), away = e => { if (!box.contains(e.target) && !button.contains(e.target)) { box.remove(); removeEventListener('pointerdown', away, true); } };
      box.append(h('b', {}, 'My lists'), ...S.lists.map(l => check(l.name, l.objects.some(o => o[0] === id), on => this.keepLists(S.lists.map(x => x.name !== l.name ? x : { ...x, objects: on ? [...x.objects, [id, this.shape]] : x.objects.filter(o => o[0] !== id) })))),
        h('button', { onclick: () => { box.remove(); removeEventListener('pointerdown', away, true); this.newList([[id, this.shape]]); } }, icon('plus', 17), 'New list with this in it'));
      document.body.append(box); addEventListener('pointerdown', away, true);
    },
    find() {
      const text = this.text.trim().toLowerCase(), k = this.kind, own = this.list();
      if (own) return own.objects.map(o => S.things.get(o[0])).filter(t => t && (!text || t.name.toLowerCase().includes(text) || String(t.id) === text));
      if (k === 'mine') return RECENT.map(id => S.things.get(id)).filter(Boolean);
      const only = { wall: t => t.shapes.some(s => s <= 3 || s === 9), both: t => t.shapes.includes(0) && !t.side && !t.hidden, deco: t => t.shapes.some(s => s >= 4 && s <= 8), roof: t => t.shapes.some(s => s >= 12 && s <= 21), ground: t => t.shapes.includes(22), door: t => t.options.some(o => o === 'Open' || o === 'Close') && /door|gate/i.test(t.name) }[k] || (WORDS[k] ? t => WORDS[k].test(t.name) : () => true);
      return S.catalog.things.filter(t => only(t) && (text || !t.hidden) && (!text || t.name.toLowerCase().includes(text) || String(t.id) === text)).sort((a, b) => (a.side === 3) - (b.side === 3) || (text ? (b.name.toLowerCase() === text) - (a.name.toLowerCase() === text) : 0) || !!b.name - !!a.name && !k && !text || b.uses - a.uses);
    },
    panel() {
      const t = this.thing();
      if (!this.gallery) this.gallery = new Gallery({ tip: t => `${t.name || 'No name'} (number ${t.id}), ${t.width} by ${t.length}`, pick: t => this.choose(t), draw: (t, e) => { const box = h('.pic'); e.append(box, h('span', {}, t.name || '' + t.id)); S.portraits.put(box, 'object', t.id, t.shape); } });
      const fill = () => { this.gallery.set(this.find()); count.textContent = this.gallery.items.length.toLocaleString('en') + ' objects'; }, count = h('span.muted');
      const wall = t.shapes.includes(0), own = this.list();
      this.gallery.chosen = t; queueMicrotask(() => { if (this.filled !== this.kind + '/' + this.text || this.kind === 'mine') { this.filled = this.kind + '/' + this.text; fill(); } else count.textContent = this.gallery.items.length.toLocaleString('en') + ' objects'; });
      return [title('Objects'), h('.row', {}, h('b.grow', {}, t.name || 'Object ' + t.id), h('button' + (S.lists.some(l => l.objects.some(o => o[0] === t.id)) ? '.on' : ''), { title: 'Put it in a list of your own', 'aria-label': 'My lists', onclick: e => this.lists(e.currentTarget) }, icon('star', 16)), h('button', { title: 'Look at it larger', onclick: () => larger(t, this.shape) }, icon('search', 16), 'Larger'), h('button', { title: 'Turn it before you place it (R)', onclick: () => { this.rot = this.rot + 1 & 3; } }, icon('turn', 16), 'Turn')), turner(S, t.id, this.shape, 300, 190), facts(t, this.shape),
        t.shapes.length > 1 ? h('select', { 'aria-label': 'Shape', onchange: e => { this.shape = +e.target.value; refresh(); } }, t.shapes.map(s => h('option', { value: s, selected: s === this.shape }, SHAPES[s]))) : null,
        choice([['one', 'One by one'], ['spray', 'Spray'], ...(wall ? [['line', 'Wall line'], ['room', 'Room']] : [])], this.way, v => { this.stop(); this.way = v; refresh(); }),
        this.way === 'spray' ? [slider('Size', 1, 30, 1, this.across, v => { this.across = v; }, tiles), slider('How many', 2, 100, 2, this.density, v => { this.density = v; }),
          group('Mix', this.mix.length ? h('.row.wrap', {}, this.mix.map(o => { const b = h('button.pic', { title: nameOf(o.id) + ': take it out of the mix', style: { width: '52px', height: '52px', padding: 0 }, onclick: () => { this.mix = this.mix.filter(x => x !== o); refresh(); } }); S.portraits.put(b, 'object', o.id, o.shape); return b; })) : h('p.muted', {}, 'Spray several objects at once, such as three kinds of trees.'),
            h('button', { disabled: this.mix.some(o => o.id === this.id && o.shape === this.shape), onclick: () => { this.mix.push({ id: this.id, shape: this.shape }); refresh(); } }, icon('plus', 17), `Add ${t.name || 'this'} to the mix`))] : null,
        this.way === 'one' && this.shape === 10 || this.way === 'spray' ? check('Turn each one at random', this.random, v => { this.random = v; }) : null,
        this.way === 'line' ? h('p.muted', {}, t.side === 1 || t.side === 2 ? 'This wall is made for caves, and only looks good from one side. From the other one, it is black or has gaps, also in the game. R turns it around.' : 'R puts it at the other side of its tiles.') : this.way === 'room' && t.side === 1 ? [h('p', {}, 'This wall is made for caves, and only has an inside. From outside, it is black or has gaps, also in the game.'), h('button', { onclick: () => { this.kind = 'both'; this.text = ''; refresh(); } }, 'Show walls for houses')] : null,
        this.way === 'room' ? [check(T.paint.hard ? 'Lay the floor chosen under "Floors" inside' : 'Lay a floor (choose a path under "Floors" first)', this.floor, v => { this.floor = v; }), check('Hide the roof when a player is inside', this.roofless, v => { this.roofless = v; })] : null,
        h('input', { type: 'search', placeholder: 'Search by name or number…', value: this.text, oninput: e => { this.text = e.target.value; clearTimeout(this.wait); this.wait = setTimeout(() => { this.filled = this.kind + '/' + this.text; fill(); }, 120); } }),
        choice(KINDS, this.kind, v => { this.kind = v; this.text = ''; refresh(); }, '.chips'),
        group('My lists', h('.row.wrap', {}, choice(S.lists.map(l => ['list:' + l.name, l.name]), this.kind, v => { this.kind = v; refresh(); }, '.chips'), h('button.quiet', { title: 'A new list of objects that you use often', onclick: () => this.newList([]) }, icon('plus', 16), 'New list'))),
        own ? h('.row.wrap', {}, h('button', { disabled: !own.objects.length, title: 'Spray all of them, mixed', onclick: () => { this.stop(); this.way = 'spray'; this.mix = own.objects.filter(o => S.things.has(o[0])).map(([id, shape]) => ({ id, shape })); refresh(); } }, 'Spray them'),
          h('button', { onclick: async () => { const name = await named('Another name', own.name, 'Change it'); if (name && name !== own.name) this.keepLists(S.lists.map(l => l === own ? { ...l, name } : l), 'list:' + name); } }, 'Rename'),
          h('button', { onclick: async () => { if (await ask('Delete this list?', `"${own.name}" goes away. The objects on your maps stay.`, 'Delete it', true)) this.keepLists(S.lists.filter(l => l !== own), ''); } }, 'Delete')) : null,
        own && !own.objects.length ? h('p.muted', {}, 'It is empty. Choose an object, and press the star beside its name.') : null, count, this.gallery.element];
    },
  };

  // ================================================================================================================= pieces
  T.pieces = {
    name: 'Pieces', icon: 'pieces', held: null, how: { ...ALL, people: false, clear: true }, mine: null,
    hint: () => T.pieces.held ? [['Click', 'put it down'], ['R', 'turn'], ['Esc', 'let go']] : [],
    hold(p) { if (!p) return; this.held = p; if (S.tool !== this) S.use('pieces'); else refresh(); S.moved(); },
    options() { return this.held?.only === 'objects' ? { things: true, walls: true, deco: true, low: true, above: true } : this.how; },
    hover(at) {
      const p = this.held; view.ghosts = []; view.area = null;
      if (!p || !at) return;
      const x = Math.round(at.fx - p.w / 2), y = Math.round(at.fy - p.l / 2);
      this.at = [x, y]; view.area = { x, y, w: p.w, l: p.l };
      let base = 1e9; for (let i = 0; i <= p.w; i++) for (let j = 0; j <= p.l; j++) if (S.land.has(x + i, y + j)) base = Math.min(base, S.land.corner(0, x + i, y + j));
      const how = this.options();
      if (base < 1e9) view.ghosts = p.objects.filter(o => how[kindOf(o.shape)] && (how.above || !o.level)).filter(o => S.view.above || o.level <= S.level || p.only).slice(0, 700).map(o => {
        let high = 0; for (let k = 0; k <= o.level; k++) high += p.high[k * (p.w + 1) * (p.l + 1) + o.x * (p.l + 1) + o.y];
        return how.heights ? { id: o.id, shape: o.shape, rot: o.rot, x: x + o.x, y: y + o.y, h: (base + high) / STEPS } : S.ghost(o, x + o.x, y + o.y);
      });
    },
    down(e, at) {
      if (!this.held || !at) return;
      this.hover(at); for (const o of this.held.objects) S.reveal(o.shape);
      toast(S.ed.once('Piece', () => drop(S.ed, this.held, ...this.at, this.options())) ? 'Put down. Ctrl Z takes it back' : 'Nothing was put down. Look at the ticks under "What to put down"');
    },
    move() {}, up() {},
    stop() { view.ghosts = []; view.area = null; },
    key(e) { if (!this.held) return; if (e.key.toLowerCase() === 'r' && !e.ctrlKey) { for (let i = 0; i < (e.shiftKey ? 3 : 1); i++) this.held = { ...turn(this.held, S.things), only: this.held.only }; S.moved(); return true; } if (e.key === 'Escape') { this.held = null; this.stop(); refresh(); return true; } },
    save(p) {
      if (!p) return;
      const input = h('input', { type: 'text', value: 'My piece', maxLength: 40 });
      const done = async () => { close(); try { const { name } = await json('piece?name=' + encodeURIComponent(input.value.trim() || 'My piece'), p); this.mine = null; toast(`Kept as "${name}" under "Pieces"`, 'good'); if (S.tool === this) refresh(); } catch (e) { toast(e.message, 'bad'); } };
      const close = dialog('Keep this piece', [h('label.group', {}, 'Name', input), h('.row.end', {}, h('button.main', { onclick: done }, 'Keep it'))]);
      input.select(); input.addEventListener('keydown', e => e.key === 'Enter' && done());
    },
    toFile(p, name) { download(new Blob([JSON.stringify(p)], { type: 'application/json' }), name + '.piece'); toast('The piece is in your Downloads folder', 'good'); },
    async fromFile(f) {
      if (!f) return;
      try {
        const { piece, objects, floors } = openPiece(await f.text(), id => S.things.has(id), S.floors.soft, S.floors.hard);
        this.hold(piece); toast(objects || floors ? `The piece is in your hand. This cache does not have ${[objects ? `${objects} of its objects` : '', floors ? `the floor of ${floors} of its tiles` : ''].filter(Boolean).join(' and ')}` : 'The piece is in your hand', objects || floors ? 'bad' : 'good');
      } catch (e) { toast(e.message, 'bad'); }
    },
    fromGame() { worldMap(S.catalog, [1, 1], (x, y, spot) => S.visit(x, y, spot), 'Look around here'); },
    picture(p) { const c = h('canvas', { width: p.w, height: p.l }), g = c.getContext('2d'); for (let x = 0; x < p.w; x++) for (let y = 0; y < p.l; y++) { const i = (x * p.l + y) * 4; g.fillStyle = css(S.colour(p.tiles[i], p.tiles[i + 1])); g.fillRect(x, p.l - 1 - y, 1, 1); } g.fillStyle = 'rgba(255,255,255,.75)'; for (const o of p.objects) if (!o.level && o.shape < 12) g.fillRect(o.x, p.l - 1 - o.y, 1, 1); Object.assign(c.style, { width: '54px', height: '54px', objectFit: 'contain', imageRendering: 'pixelated', background: '#0f1317', borderRadius: '6px' }); return c; },
    panel() {
      const p = this.held;
      if (!this.mine) { this.mine = []; json('pieces').then(list => { this.mine = list; if (S.tool === this) refresh(); }).catch(() => {}); }
      return [title('Pieces'), h('button.main', { onclick: () => this.fromGame() }, icon('world', 18), 'Get a place from the game'), h('p.muted', {}, 'Take a house, a street or a whole town out of the game, and put it on your map.'),
        p ? group('In your hand', h('.row', {}, this.picture(p), h('.grow', {}, h('b', {}, `${p.w} by ${p.l} tiles`), h('br'), h('span.muted', {}, `${p.objects.length} objects`))),
          p.only ? null : [h('h3', {}, 'What to put down'), h('.ticks', {}, [['over', 'Paths and water'], ['under', 'Soft ground'], ['heights', 'Heights'], ['things', 'Things and roofs'], ['walls', 'Walls'], ['deco', 'On walls'], ['low', 'On the ground'], ['flags', 'Blocked tiles'], ['above', 'Floors above'], p.lamps?.length ? ['lamps', `Lamps (${p.lamps.length})`] : null, p.npcs.length ? ['people', `NPCs (${p.npcs.length})`] : null].filter(Boolean).map(([key, name]) => check(name, this.how[key], v => { this.how[key] = v; S.moved(); }))),
            h('.row', {}, h('button.quiet', { onclick: () => { Object.assign(this.how, ALL); S.moved(); refresh(); } }, 'All of it'), h('button.quiet', { onclick: () => { for (const key in ALL) this.how[key] = false; S.moved(); refresh(); } }, 'Nothing')),
            check('First take away what is there of the same', this.how.clear, v => { this.how.clear = v; })],
          h('.row.wrap', {}, h('button', { onclick: () => this.key({ key: 'r' }) }, icon('turn', 17), 'Turn'), h('button', { onclick: () => this.save(p) }, icon('star', 17), 'Keep it'), h('button', { title: 'To keep it somewhere else, or to give it to somebody', onclick: () => this.toFile(p, 'My piece') }, icon('game', 17), 'Save as a file'), h('button', { onclick: () => this.key({ key: 'Escape' }) }, 'Let go'))) : null,
        group('Kept pieces', this.file ||= h('input', { type: 'file', accept: '.piece', hidden: true, onchange: e => { this.fromFile(e.target.files[0]); e.target.value = ''; } }), h('button', { onclick: () => this.file.click() }, 'Open a piece from a file'), this.mine.length ? h('.list', {}, this.mine.map(m => h('.row', {}, h('span.grow', {}, m), h('button', { onclick: async () => this.hold(await json('piece?name=' + encodeURIComponent(m))) }, 'Use'), h('button.quiet', { title: 'Save as a file', 'aria-label': `Save ${m} as a file`, onclick: async () => { try { this.toFile(await json('piece?name=' + encodeURIComponent(m)), m); } catch (e) { toast(e.message, 'bad'); } } }, icon('game', 16)), h('button.quiet', { 'aria-label': 'Delete ' + m, onclick: async () => { if (await ask('Delete this piece?', `"${m}" will be gone. Maps where you used it stay as they are.`, 'Delete it', true)) { await json('unpiece?name=' + encodeURIComponent(m), {}); this.mine = null; refresh(); } } }, icon('trash', 16))))) : h('p.muted', {}, 'Nothing yet. Choose an area on your map, and keep it here to use it again on any map.'))];
    },
  };

  // ================================================================================================================= lamps
  /** The names of the ways to flicker that somebody may want, by their numbers in the client */
  const FLICKERS = [[0, 'Steady'], [16, 'Shimmer'], [11, 'Candle'], [6, 'Torch'], [8, 'Fire'], [14, 'Slow pulse'], [4, 'Blink']];
  const LIGHTS = [['Torch', 0xffa040, 28, 220, 3, 6], ['Candle', 0xffc060, 14, 144, 2, 11], ['Fire', 0xff7828, 36, 96, 4, 8], ['White lamp', 0xfff0d8, 36, 384, 4, 0], ['Moon', 0x7898ff, 30, 512, 6, 0], ['Magic', 0xb060ff, 36, 144, 3, 14], ['Poison', 0x68ff58, 30, 112, 3, 14], ['Lava', 0xff4010, 42, 64, 4, 16]];
  T.lamps = {
    name: 'Lamps', icon: 'lamps', chosen: -1, room: true, all: null,
    next: { high: 220, reach: 3, colour: colourOf(0xffa040, 28), flicker: 6 },
    hint: () => T.lamps.chosen >= 0 ? [['Drag', 'move'], ['Del', 'remove'], ['Click beside it', 'let go']] : [['Click', 'place a lamp'], ['Click on a lamp', 'change it']],
    /** After undo: the same one stays chosen, although it may have another place in the list, or none */
    again(before, now) { const o = before[this.chosen], i = now.indexOf(o); this.chosen = !o ? -1 : i >= 0 ? i : before.length === now.length ? this.chosen : -1; },
    list: () => S.info.lamps, one() { return S.info.lamps[this.chosen]; },
    start() { this.chosen = -1; lights().then(all => { this.all = all; if (S.tool === this) { refresh(); S.tags(); } }); S.tags(); },
    stop() { this.chosen = -1; this.drag = null; view.area = null; view.brush = null; S.ed?.end(); },
    walls(level) { const key = S.changes + '/' + level; if (this.wallsOf !== key) { this.wallsOf = key; this.grid = S.land.walls(level, things()); } return this.grid; },
    /** Which tiles it lights: walls stop it, or not */
    fit(l) { const { rows, ...plain } = l, own = this.room ? inRoom(plain, S.land, this.walls(l.level)) : undefined; return own ? { ...plain, rows: own } : plain; },
    at(at) { return { x: at.x * IN_TILE + IN_TILE / 2, y: at.y * IN_TILE + IN_TILE / 2 }; },
    /** The lamp under the mouse, or -1 */
    under() { let best = -1, least = 18; S.info.lamps.forEach((l, i) => { const p = S.onScreen(l.x / IN_TILE, l.y / IN_TILE, this.high(l)); if (!p || l.level > S.level && !view.above) return; const d = Math.hypot(p[0] - S.mouse.x, p[1] - S.mouse.y); if (d < least) { least = d; best = i; } }); return best; },
    high(l) { const [x, y] = tileOf(l); return S.land.corner(l.level, x, y) / STEPS + l.high / IN_TILE; },
    /** Something that would burn or shine, and where it is */
    burning(n) { const o = n && n < 0x80000000 ? S.land.objects.get(n) : null; if (!o || !WORDS.light.test(S.things.get(o.id)?.name || '')) return null; const [w, l] = size(S.things.get(o.id), o.shape, o.rot); return { level: o.level, x: Math.round((o.x + w / 2) * IN_TILE), y: Math.round((o.y + l / 2) * IN_TILE) }; },
    hover(at) {
      this.over = this.under(); view.hover = 0; view.brush = null;
      const l = this.over >= 0 ? S.info.lamps[this.over] : this.one();
      if (this.over < 0 && this.chosen < 0) { const n = view.pick(S.mouse.x, S.mouse.y); if (this.burning(n)) view.hover = n; else if (at?.inside) view.brush = { x: at.x + 0.5, y: at.y + 0.5, r: this.next.reach + 0.5, soft: 0.1 }; }
      else if (l && l.level === S.level) view.brush = { x: l.x / IN_TILE, y: l.y / IN_TILE, r: l.reach + 0.5, soft: 0.1 };
      view.canvas.style.cursor = this.over >= 0 || view.hover ? 'pointer' : '';
    },
    down(e, at) {
      const spot = this.burning(view.pick(S.mouse.x, S.mouse.y)) || (at?.inside ? { level: S.level, ...this.at(at) } : null);
      // On a tile that has a lamp already, that one is meant
      let n = this.under(); if (n < 0 && spot && this.chosen < 0) n = S.info.lamps.findIndex(l => l.level === spot.level && tileOf(l).join() === tileOf(spot).join());
      if (n >= 0) { const l = S.info.lamps[n]; this.chosen = n; this.drag = at ? { from: at, x: l.x, y: l.y } : null; S.tags(); return refresh(); }
      if (this.chosen >= 0) { this.chosen = -1; S.tags(); return refresh(); }
      if (!spot) return;
      S.ed.once('Lamp', () => S.ed.put('lamps', [...S.info.lamps, this.fit({ ...this.next, ...spot, phase: Math.random() * 8 | 0 })]));
    },
    move(at) {
      // By as much as the mouse goes: in 3D the bulb is above its tile, and the ground behind it is another one
      const l = this.one(), d = this.drag; if (!d || !l || !at) return;
      const by = (old, more, tiles) => { const tile = Math.floor(old / IN_TILE); return old + (Math.max(0, Math.min(tiles - 1, tile + more)) - tile) * IN_TILE; }, to = { x: by(d.x, at.x - d.from.x, S.land.w), y: by(d.y, at.y - d.from.y, S.land.l) };
      if (l.x === to.x && l.y === to.y) return;
      if (!S.ed.stroke) S.ed.begin('Move lamp'); this.put(this.fit({ ...l, ...to }));
    },
    up() { this.drag = null; S.ed.end(); },
    put(l) { S.ed.put('lamps', S.info.lamps.map((o, i) => i === this.chosen ? l : o)); },
    /** Changes the chosen lamp, or the one that comes next */
    change(by, anew) {
      const l = this.one(); Object.assign(this.next, by);
      if (!l) return;
      if (!S.ed.stroke) S.ed.begin('Lamp');
      this.put(anew ? this.fit({ ...l, ...by }) : { ...l, ...by });
      const mine = S.ed.stroke; clearTimeout(this.wait); this.wait = setTimeout(() => { if (S.ed.stroke === mine) S.ed.end(); }, 600);
    },
    key(e) { if (this.one() && (e.key === 'Delete' || e.key === 'Backspace')) { this.remove(); return true; } if (this.one() && e.key === 'Escape') { this.chosen = -1; S.tags(); refresh(); return true; } },
    remove() { const gone = this.chosen; this.chosen = -1; S.ed.once('Remove lamp', () => S.ed.put('lamps', S.info.lamps.filter((_, i) => i !== gone))); refresh(); },
    /** A lamp at everything that burns and has none yet */
    everywhere() {
      const more = [], taken = new Set(S.info.lamps.map(l => l.level + ',' + tileOf(l)));
      for (const o of S.land.objects.values()) { const spot = this.burning(o.n), at = spot && spot.level + ',' + tileOf(spot); if (!spot || taken.has(at)) continue; taken.add(at); more.push(this.fit({ ...this.next, ...spot, phase: Math.random() * 8 | 0 })); }
      if (!more.length) return toast('Everything that burns has a lamp already');
      if (S.info.lamps.length + more.length > 5000) return toast('Those are too many lamps for one map', 'bad');
      S.ed.once('Lamps', () => S.ed.put('lamps', [...S.info.lamps, ...more])); toast(`${more.length} new lamps. Ctrl Z takes them away`, 'good'); refresh();
    },
    panel() {
      const l = this.one(), s = l || this.next, { all } = this;
      if (!all) return [title('Lamps')];
      const known = FLICKERS.some(([n]) => n === s.flicker);
      const count = l ? mask(l).reduce((a, b) => a + b, 0) : 0;
      return [title(l ? 'A lamp' : 'Lamps'), h('p.muted', {}, l ? `Tile ${tileOf(l).join(', ')}${l.level ? ', floor ' + l.level : ''}. It lights ${count} tiles.` : `${S.info.lamps.length} on this map. Click on the ground, or on a torch, to place one like this:`),
        l ? null : group('Kind', h('.lights', {}, LIGHTS.map(([name, rgb, bright, high, reach, flicker]) => h('button' + (s.colour === colourOf(rgb, bright) && s.high === high && s.reach === reach && s.flicker === flicker ? '.on' : ''), { onclick: () => { this.next = { high, reach, flicker, colour: colourOf(rgb, bright) }; refresh(); } }, h('span.dot', { style: { background: css(rgb), boxShadow: `0 0 9px 2px ${css(rgb)}` } }), name)))),
        h('label.row', {}, h('span.grow', {}, 'Colour'), h('input', { type: 'color', value: css(all.palette[clear(s.colour)]), oninput: e => { const now = this.one() || this.next; this.change({ colour: colourOf(parseInt(e.target.value.slice(1), 16), now.colour & 127) }); } })),
        slider('Brightness', 1, 100, 1, s.colour & 127, v => { const now = this.one() || this.next; this.change({ colour: now.colour & 0xff80 | v }); }),
        slider('Reach', 1, 12, 1, s.reach, v => this.change({ reach: v }, true), tiles),
        slider('Height', 0, 768, 8, s.high, v => this.change({ high: v }), v => (v / IN_TILE).toFixed(1) + ' tiles'),
        group('It burns', choice(known ? FLICKERS : [...FLICKERS, [s.flicker, 'As in the game']], s.flicker, v => this.change({ flicker: v }))),
        check('Walls stop the light', l ? !!l.rows || this.room : this.room, v => { this.room = v; if (l) { S.ed.once('Lamp', () => this.put(this.fit(l))); refresh(); } }),
        l ? h('.row.wrap', {}, h('button', { onclick: () => { const { reach, high, colour: c, flicker } = l; this.next = { reach, high, colour: c, flicker }; this.chosen = -1; S.tags(); refresh(); } }, icon('plus', 17), 'More of these'), h('button', { onclick: () => this.remove() }, icon('trash', 17), 'Remove'))
          : [h('button', { onclick: () => this.everywhere() }, icon('lamps', 17), 'Light all torches, fires and candles'), S.info.lamps.length ? h('button', { onclick: async () => { if (await ask('Take away all lamps?', `All ${S.info.lamps.length} lamps of this map go away. Ctrl Z brings them back.`, 'Take them away', true)) { S.ed.once('Lamps', () => S.ed.put('lamps', [])); refresh(); } } }, icon('trash', 17), 'Take away all lamps') : null],
        h('p.muted', {}, 'Lamps show best in the dark: choose "Night" or "Cave" under "Sky". Players see them with "Lighting detail" on in their graphics settings.')];
    },
  };

  // ================================================================================================================= people
  T.people = {
    name: 'NPCs', icon: 'people', pick: true, id: null, direction: 4, chosen: -1, text: '',
    hint: () => T.people.chosen >= 0 ? [['R', 'turn'], ['Del', 'remove'], ['Drag', 'move']] : [['Click', 'place'], ['Click on an NPC', 'change it'], ['R', 'turn']],
    /** After undo: the same one stays chosen, although it may have another place in the list, or none */
    again(before, now) { const o = before[this.chosen], i = now.indexOf(o); this.chosen = !o ? -1 : i >= 0 ? i : before.length === now.length ? this.chosen : -1; },
    /** Why an NPC cannot stand there, or nothing */
    not(id, level, x, y) { const s = S.people.get(id)?.size || 1; return x + s > S.land.w || y + s > S.land.l ? `This NPC is ${s} by ${s} tiles, and goes over the edge of the map here` : S.info.npcs.some(n => n.level === level && n.x === x && n.y === y) ? 'There is an NPC on this tile already' : ''; },
    set(list) { S.ed.once('NPC', () => S.ed.put('npcs', list)); },
    hover(at) { view.ghosts = []; view.hover = view.pick(S.mouse.x, S.mouse.y); if (view.hover < 0x80000000) view.hover = 0; if (!at?.inside || this.id === null || view.hover || this.chosen >= 0) return; view.ghosts = [{ ...S.person({ id: this.id, x: at.x, y: at.y, level: S.level, direction: this.direction }), bad: !!this.not(this.id, S.level, at.x, at.y) }]; },
    down(e, at) {
      const n = view.pick(S.mouse.x, S.mouse.y);
      if (n >= 0x80000000) { this.chosen = n - 0x80000000; const m = S.info.npcs[this.chosen]; this.drag = at && m ? { from: at, x: m.x, y: m.y } : null; refresh(); return; }
      if (this.chosen >= 0) { this.chosen = -1; refresh(); return; }
      if (!at?.inside) return;
      if (this.id === null) return toast('Choose an NPC on the right first');
      const why = this.not(this.id, S.level, at.x, at.y); if (why) return toast(why);
      this.set([...S.info.npcs, { id: this.id, level: S.level, x: at.x, y: at.y, direction: this.direction }]);
    },
    move(at) { const d = this.drag, n = S.info.npcs[this.chosen]; if (!d || !n || !at?.inside) return; const s = S.people.get(n.id)?.size || 1, x = Math.max(0, Math.min(S.land.w - s, d.x + at.x - d.from.x)), y = Math.max(0, Math.min(S.land.l - s, d.y + at.y - d.from.y)); if (x === n.x && y === n.y) return; if (!S.ed.stroke) S.ed.begin('Move NPC'); S.ed.put('npcs', S.info.npcs.map((o, i) => i === this.chosen ? { ...o, x, y } : o)); },
    up() { this.drag = null; S.ed.end(); },
    stop() { this.chosen = -1; view.ghosts = []; },
    change(by) { this.set(S.info.npcs.map((o, i) => i === this.chosen ? { ...o, ...by } : o)); refresh(); },
    key(e) {
      const n = S.info.npcs[this.chosen];
      if (e.key.toLowerCase() === 'r' && !e.ctrlKey) { const by = e.shiftKey ? 7 : 1; if (n) this.change({ direction: n.direction + by & 7 }); else { this.direction = this.direction + by & 7; S.moved(); } return true; }
      if (n && (e.key === 'Delete' || e.key === 'Backspace')) { this.set(S.info.npcs.filter((_, i) => i !== this.chosen)); this.chosen = -1; refresh(); return true; }
    },
    panel() {
      const n = S.info.npcs[this.chosen], p = n && S.people.get(n.id);
      if (n) return [title(p?.name || 'NPC ' + n.id), h('p.muted', {}, `Number ${n.id}${p?.combat > 0 ? ', level ' + p.combat : ''}, looks ${SIDES[n.direction]}`), h('.row.wrap', {}, h('button', { onclick: () => this.key({ key: 'r' }) }, icon('turn', 17), 'Turn'), h('button', { onclick: () => this.key({ key: 'Delete' }) }, icon('trash', 17), 'Remove'), h('button', { onclick: () => { this.id = n.id; this.chosen = -1; refresh(); } }, icon('plus', 17), 'More of these')), h('button', { onclick: () => { this.chosen = -1; refresh(); } }, 'Back to the list')];
      if (!this.gallery) this.gallery = new Gallery({ tip: t => `${t.name || 'No name'} (number ${t.id})${t.combat > 0 ? ', level ' + t.combat : ''}`, pick: t => { this.id = t.id; refresh(); }, draw: (t, e) => { const box = h('.pic'); e.append(box, h('span', {}, t.name || '' + t.id)); S.portraits.put(box, 'npc', t.id, 10); } });
      const fill = () => { const text = this.text.trim().toLowerCase(); this.gallery.set(S.catalog.people.filter(t => !text ? t.name : t.name.toLowerCase().includes(text) || String(t.id) === text)); }, chosen = S.people.get(this.id);
      if (!this.gallery.items.length) queueMicrotask(fill);
      return [title('NPCs'), h('p.muted', {}, chosen ? `Click on the map to place: ${chosen.name || chosen.id}` : `${S.info.npcs.length} on this map. Choose one to place it.`), h('input', { type: 'search', placeholder: 'Search by name or number…', value: this.text, oninput: e => { this.text = e.target.value; clearTimeout(this.wait); this.wait = setTimeout(fill, 120); } }), this.gallery.element];
    },
  };

  // ================================================================================================================= travel
  T.travel = {
    name: 'Travel', icon: 'travel', way: null, from: null,
    hint: () => T.travel.way === 'start' ? [['Click', 'where players arrive']] : T.travel.way === 'from' ? [['Click', 'on a ladder, stairs or a portal']] : T.travel.way === 'to' ? [['Click', 'where it leads to. You can change the floor first']] : [],
    stop() { this.way = this.from = null; view.ghosts = []; view.hover = 0; view.area = null; },
    hover(at) { view.hover = 0; view.area = null; if (this.way === 'from') view.hover = aimed()?.n || 0; else if (this.way && at?.inside) view.area = { x: at.x, y: at.y, w: 1, l: 1 }; },
    down(e, at) {
      if (this.way === 'start' && at?.inside) { S.ed.once('Start', () => S.ed.put('start', [S.level, at.x, at.y])); this.stop(); toast('Players arrive here now', 'good'); }
      else if (this.way === 'from') {
        const o = aimed();
        if (!o) return toast('Click on an object, such as a ladder', 'bad');
        if (!uses(S.things.get(o.id)).length) return toast(`Players cannot click on ${nameOf(o.id)}. Take one with an option, such as a ladder`, 'bad');
        this.from = { level: o.level, x: o.x, y: o.y }; this.way = 'to';
      } else if (this.way === 'to' && at?.inside) { this.link({ map: S.info.id, toLevel: S.level, toX: at.x, toY: at.y }); }
      refresh();
    },
    link(to) { const f = this.from; S.ed.once('Link', () => S.ed.put('links', [...S.info.links.filter(l => l.x !== f.x || l.y !== f.y || l.level !== f.level), { ...f, ...to }])); this.stop(); toast('The way is made', 'good'); refresh(); },
    move() {}, up() {},
    world() {
      const x = h('input', { type: 'number', placeholder: '3222' }), y = h('input', { type: 'number', placeholder: '3218' }), z = h('input', { type: 'number', value: 0, min: 0, max: 3 });
      const close = dialog('To a place in the game', [h('p.muted', {}, 'The numbers of the tile. In the game, the command ::pos shows them.'), h('.row', {}, h('label.grow', {}, 'X', x), h('label.grow', {}, 'Y', y), h('label.grow', {}, 'Floor', z)), h('.row.end', {}, h('button', { onclick: () => { close(); worldMap(S.catalog, [1, 1], (i, j) => { this.link({ map: 'world', toLevel: 0, toX: i * 64 + 32, toY: j * 64 + 32 }); }, 'Lead to the middle of this square'); } }, 'Choose on the map'), h('button.main', { onclick: () => { if (!(+x.value > 0 && +y.value > 0 && +x.value < 16384 && +y.value < 16384 && +z.value >= 0 && +z.value < 4)) return toast('Those are not the numbers of a tile', 'bad'); close(); this.link({ map: 'world', toLevel: +z.value, toX: +x.value, toY: +y.value }); } }, 'Make the way'))]);
    },
    panel() {
      const s = S.info.start, name = l => { const o = S.land.on(l.level, l.x, l.y).find(o => uses(S.things.get(o.id)).length); return o ? nameOf(o.id) : 'Nothing there any more'; };
      return [title('Travel'), group('Where players arrive', h('p.muted', {}, `Tile ${s[1]}, ${s[2]}${s[0] ? ', floor ' + s[0] : ''}`), h('button' + (this.way === 'start' ? '.on' : ''), { onclick: () => { this.way = 'start'; refresh(); } }, icon('travel', 17), 'Choose another tile')),
        group('Ladders, stairs and portals', h('p.muted', {}, 'Make an object take players to another tile when they click on it.'), this.way === 'to' ? [h('p', {}, 'Now click on the tile it leads to.'), h('button', { onclick: () => this.world() }, icon('world', 17), 'Or to a place in the game')] : h('button' + (this.way === 'from' ? '.on' : '.main'), { onclick: () => { this.way = 'from'; refresh(); } }, icon('plus', 17), 'New way')),
        S.info.links.length ? group('On this map', h('.list', {}, S.info.links.map((l, i) => h('.row', {}, h('span.grow', {}, name(l), h('br'), h('span.muted', {}, `${l.x}, ${l.y} to ${l.map === 'world' ? 'the game at ' : ''}${l.toX}, ${l.toY}${l.toLevel ? ', floor ' + l.toLevel : ''}`)), h('button.quiet', { 'aria-label': 'Remove', onclick: () => { S.ed.once('Link', () => S.ed.put('links', S.info.links.filter((_, k) => k !== i))); refresh(); } }, icon('trash', 16)))))) : null];
    },
  };

  // ================================================================================================================= walking
  T.blocked = {
    name: 'Walkable', icon: 'blocked', way: 'block', across: 1, brush: true, walk: true,
    hint: () => [['Drag', 'paint'], ['Red', 'players cannot walk there'], ['[ ]', 'size']],
    hover(at) { if (!at) { view.brush = null; return; } const u = under(S.land, at, this.across, true); view.brush = { x: u.cx, y: u.cy, r: this.across / 2, square: true }; },
    down(e, at) { if (!at) return; S.ed.begin('Walkable'); this.on = true; this.last = null; this.move(at); },
    move(at) {
      if (!this.on || !at) return;
      const level = this.way === 'bridge' || this.way === 'nobridge' ? 1 : S.level, change = { block: f => f | BLOCKED, free: f => f & ~BLOCKED, roof: f => f | 4, noroof: f => f & ~4, bridge: f => f | BRIDGE, nobridge: f => f & ~BRIDGE }[this.way];
      between(this.last, at, 0.5, p => { for (const [x, y] of under(S.land, p, this.across, true).list) { const i = S.land.at(level, x, y); S.ed.set(i, undefined, undefined, undefined, change(S.land.flags[i])); } }); this.last = at;
    },
    up() { this.on = false; S.ed.end(); },
    panel() {
      return [title('Walkable'), h('p.muted', {}, 'Red is where players cannot walk, because of the ground, a wall or an object.'),
        choice([['block', 'Block'], ['free', 'Free']], ['block', 'free'].includes(this.way) ? this.way : null, v => { this.way = v; refresh(); }), slider('Size', 1, 20, 1, this.across, v => { this.across = v; }, tiles),
        group('Under a roof', h('p.muted', {}, 'When a player stands on a purple tile, everything above is hidden, so that one can see into the house.'), choice([['roof', 'Under a roof'], ['noroof', 'Open air']], this.way, v => { this.way = v; refresh(); })),
        group('Bridges', h('p.muted', {}, 'On a blue tile players walk on floor 1 as if it were the ground. Build the bridge on floor 1.'), choice([['bridge', 'Bridge'], ['nobridge', 'No bridge']], this.way, v => { this.way = v; refresh(); }))];
    },
  };

  // ================================================================================================================= signs of the small map
  T.signs = {
    name: 'Map signs', icon: 'sign', id: null, every: false,
    hint: () => T.signs.id == null ? [['Choose', 'a sign on the right']] : [['Click', 'put the sign there'], ['Ctrl click', 'take a sign away']],
    all: () => [...S.land.objects.values()].filter(o => S.signs.has(o.id)),
    /** Something that one can see, and that has a sign by itself. It is not taken away with a sign. */
    real: o => S.things.get(o.id)?.name || '',
    sign() { return S.catalog.signs.find(s => s.id === this.id); },
    stop() { view.area = null; },
    hover(at) { view.area = at?.inside ? { x: at.x, y: at.y, w: 1, l: 1 } : null; },
    move() {}, up() {},
    down(e, at) {
      if (!at?.inside) return;
      if (e.ctrlKey) {
        const near = this.all().filter(o => o.level === S.level && !this.real(o)).map(o => [Math.hypot(o.x + 0.5 - at.fx, o.y + 0.5 - at.fy), o]).sort((a, b) => a[0] - b[0])[0];
        if (!near || near[0] > 2) return toast('There is no sign here');
        this.take(near[1]); return;
      }
      const s = this.sign(); if (!s) return toast('Choose a sign on the right first');
      const old = S.land.on(S.level, at.x, at.y).filter(o => place(o.shape) === 3), seen = old.filter(o => !S.signs.has(o.id));
      S.ed.once('Sign', () => { old.forEach(o => S.ed.remove(o.n)); S.ed.add({ id: s.object, shape: 22, rot: 0, level: S.level, x: at.x, y: at.y }); });
      if (seen.length) toast(`${nameOf(seen[0].id)} lay on this tile, and made room for the sign. Ctrl Z brings it back`);
      refresh();
    },
    take(o) { S.ed.once('Remove', () => S.ed.remove(o.n)); refresh(); },
    panel() {
      const all = S.catalog.signs.filter(s => s.object != null), rest = S.catalog.signs.filter(s => s.object == null), list = this.every ? all : all.slice(0, 48), mine = this.all(), s = this.sign(), picture = signImage;
      const used = s => s.uses > 1 ? `The game has it at ${s.uses} places` : s.uses ? 'The game has it at one place' : 'The game has it nowhere';
      return [title('Map signs'), h('p.muted', {}, 'Players see these on their small map. On the ground there is nothing to see of them.'),
        h('.signs', {}, list.map(s => h('button' + (s.id === this.id ? '.on' : ''), { title: used(s), 'aria-label': `Sign ${s.id}`, 'aria-pressed': s.id === this.id, onclick: () => { this.id = s.id; refresh(); } }, picture(s.id)))),
        all.length > 48 ? h('button', { onclick: () => { this.every = !this.every; refresh(); } }, this.every ? 'Show fewer' : `Show all ${all.length}`) : null,
        s ? group('The sign you hold', h('.row', {}, picture(s.id), h('span', {}, used(s))), s.where ? h('button', { onclick: () => S.visit(s.where[0] >> 6, s.where[1] >> 6, { x: s.where[0], y: s.where[1], sign: s.id }) }, icon('world', 17), 'See where the game has it') : null) : h('p.muted', {}, 'The game has no names for them. Choose one, and you can look where the game has it. The most used ones come first.'),
        group('On this map', mine.length ? h('.list', {}, mine.slice(0, 100).map(o => h('.row', {}, picture(S.signs.get(o.id)), h('button.quiet.grow', { title: 'Go there', onclick: () => { S.setLevel(o.level); Object.assign(view.camera, { x: o.x + 0.5, y: o.y + 0.5 }); S.look = true; } }, `${this.real(o) ? this.real(o) + ', tile' : 'Tile'} ${o.x}, ${o.y}${o.level ? ', floor ' + o.level : ''}`), this.real(o) ? null : h('button.quiet', { title: 'Take it away', 'aria-label': 'Take it away', onclick: () => this.take(o) }, icon('trash', 16))))) : h('p.muted', {}, 'No signs yet.')),
        h('p.muted', {}, 'In the game a sign can be up to 3 tiles further, since the client looks for free ground for it each time.'),
        rest.length ? group('Only with something one can see', h('.list', {}, rest.map(s => h('button.pickmap', { onclick: () => { const t = S.things.get(s.seen); if (!t) return toast('This object cannot be placed', 'bad'); T.objects.take({ id: t.id, shape: t.shape, rot: 0 }); S.use('objects'); } }, picture(s.id), h('span.grow', {}, nameOf(s.seen)))))) : null];
    },
  };

  // ================================================================================================================= the sky
  const SKIES = { Day: {}, Morning: { sunColour: 0xffe2b8, sunX: -90, sunY: -35, sunZ: 10, fogColour: 0xe8c9a0, ambient: 1.05, sun: 0.8 }, Evening: { sunColour: 0xffc79a, sunX: 80, sunY: -50, sunZ: -20, fogColour: 0xb5684a, ambient: 1.12, sun: 0.95, fogRange: 600 }, Night: { sunColour: 0x8fa6e8, ambient: 0.62, sun: 0.35, shade: 0.8, fogColour: 0x0b1024, fogRange: 1400 }, Cave: { ambient: 1.25, sun: 0.6, shade: 0.9, fogColour: 0, fogRange: 900 }, Swamp: { sunColour: 0xdfe8c4, ambient: 0.92, sun: 0.4, fogColour: 0x5d6b4a, fogRange: 2600 }, Snow: { sunColour: 0xf2f6ff, ambient: 1.18, sun: 0.55, fogColour: 0xdfe8f2, fogRange: 1800 }, Lava: { sunColour: 0xffa070, ambient: 0.9, sun: 0.6, fogColour: 0x3a0f05, fogRange: 1500 } };
  T.sky = {
    name: 'Sky', icon: 'sky', hint: () => [['Fog', 'is what players see far away']],
    change(by) { if (!S.ed.stroke) S.ed.begin('Sky'); S.ed.put('sky', { ...S.info.sky, ...by }); const mine = S.ed.stroke; clearTimeout(this.wait); this.wait = setTimeout(() => { if (S.ed.stroke === mine) S.ed.end(); }, 600); },
    stop() { S.ed.end(); }, down() {}, move() {}, up() {},
    panel() {
      const s = S.info.sky, hex = c => '#' + (c & 0xffffff).toString(16).padStart(6, '0'), turned = Math.round((Math.atan2(s.sunX, s.sunZ) * 180 / Math.PI + 360) % 360), flat2 = Math.hypot(s.sunX, s.sunZ), high = Math.round(Math.atan2(-s.sunY, flat2) * 180 / Math.PI);
      let a = turned, b = high; const sun = () => { const r = 100 * Math.cos(b * Math.PI / 180); this.change({ sunX: Math.round(r * Math.sin(a * Math.PI / 180)), sunZ: Math.round(r * Math.cos(a * Math.PI / 180)), sunY: -Math.max(1, Math.round(100 * Math.sin(b * Math.PI / 180))) }); };
      const colour = (name, key) => h('label.row', {}, h('span.grow', {}, name), h('input', { type: 'color', value: hex(s[key]), oninput: e => this.change({ [key]: parseInt(e.target.value.slice(1), 16) }) }));
      return [title('Sky and light'), h('.row.wrap', {}, Object.entries(SKIES).map(([name, by]) => h('button', { onclick: () => { this.change({ ...SKY, ...by }); refresh(); } }, name))), check('Show the fog here too', view.fog, v => { view.fog = v; keep.set('fog', v); }),
        group('Sun', colour('Colour', 'sunColour'), slider('Comes from', 0, 359, 1, turned, v => { a = v; sun(); }, v => SIDES[Math.round(v / 45) & 7]), slider('Height', 5, 90, 1, high, v => { b = v; sun(); }, v => v + '°'), slider('Strength', 0, 2, 0.05, s.sun, v => this.change({ sun: v })), slider('Light everywhere', 0.2, 2, 0.05, s.ambient, v => this.change({ ambient: v })), slider('Dark sides', 0, 2, 0.05, s.shade, v => this.change({ shade: v }))),
        group('Fog', colour('Colour', 'fogColour'), slider('How far it reaches', 0, 6000, 50, s.fogRange, v => this.change({ fogRange: v }))),
        group('Glow around bright things', slider('Begins at', 0.2, 1, 0.02, s.bloomThreshold ?? 1, v => this.change({ bloomThreshold: v })), slider('Strength', 0, 3, 0.05, s.bloomStrength ?? 0.25, v => this.change({ bloomStrength: v })), check('Show it here', view.bloom, v => { view.bloom = v; keep.set('bloom', v); }), h('p.muted', {}, 'Players see it with "Bloom" on in their graphics settings.'))];
    },
  };

  // ================================================================================================================= trying it out
  /** The movements of players in the game, for a man of the game */
  const PLAYER = 1426, BODY = 1, STAND = 0, STEP = 1, RUN = 2;
  T.walk = {
    name: 'Walk around', walk: false, runs: true, hint: () => [['Click', 'walk there'], ['Esc', 'back to building']],
    start() { for (const way of [STAND, RUN, STEP]) view.motion(`npc=${BODY}&stance=${PLAYER}&way=${way}`); const [level, x, y] = S.info.start; this.me = { level, x, y, fx: x, fy: y, yaw: 0, path: [] }; this.old = { ...view.camera, fog: view.fog, grid: view.grid, above: view.above, floor: S.level }; view.grid = 0; view.fog = true; view.single = true; S.setLevel(level); view.above = true; Object.assign(view.camera, { x: x + 0.5, y: y + 0.5, far: 15, pitch: 0.55 }); },
    stop() { if (!this.old) return; const { fog, grid, above, floor, ...camera } = this.old; Object.assign(view.camera, camera); Object.assign(view, { fog, grid, above }); this.me = this.old = null; view.single = false; view.brush = view.area = null; S.setLevel(floor); S.people2(); },
    walls() { if (this.wallsOf !== S.changes + '/' + this.me.level) { this.wallsOf = S.changes + '/' + this.me.level; this.grid = S.land.walls(this.me.level, S.things); } return this.grid; },
    can(x, y, i, j) {
      const w = this.walls(), l = S.land, at = (a, b) => l.has(a, b) ? w[a * l.l + b] : 1, out = i < 0 ? 2 : i > 0 ? 8 : 0, up = j > 0 ? 4 : j < 0 ? 16 : 0;
      if (at(x + i, y + j) & 1 || at(x, y) & (out | up)) return false;
      return !i || !j || !(at(x + i, y) & (1 | up)) && !(at(x, y + j) & (1 | out));
    },
    way(tx, ty) { // the shortest way, or the one that ends closest
      const l = S.land, from = new Map([[this.me.x * l.l + this.me.y, -1]]), line = [[this.me.x, this.me.y]]; let best = line[0], least = 1e9;
      for (let k = 0; k < line.length && k < 40000; k++) { const [x, y] = line[k], d = Math.hypot(x - tx, y - ty); if (d < least) { least = d; best = line[k]; } if (!d) break; for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) { const to = (x + i) * l.l + y + j; if (l.has(x + i, y + j) && !from.has(to) && this.can(x, y, i, j)) { from.set(to, x * l.l + y); line.push([x + i, y + j]); } } }
      const path = []; for (let at = best[0] * l.l + best[1]; from.get(at) !== -1; at = from.get(at)) path.unshift([Math.floor(at / l.l), at % l.l]);
      return path;
    },
    down(e, at) {
      const o = S.land.objects.get(view.pick(S.mouse.x, S.mouse.y)), link = o && S.info.links.find(l => l.x === o.x && l.y === o.y && l.level === o.level);
      if (link) { if (link.map === 'world') return toast('In the game, this leads out of your map'); Object.assign(this.me, { level: link.toLevel, x: link.toX, y: link.toY, fx: link.toX, fy: link.toY, path: [] }); S.setLevel(link.toLevel); view.above = true; return; }
      if (at) this.to(at.x, at.y);
    },
    to(x, y) { this.me.path = this.way(x, y); view.area = { x, y, w: 1, l: 1 }; },
    move() {}, up() {},
    always(dt) {
      const m = this.me; if (!m) return;
      const goes = m.path.length > 0, way = !goes ? STAND : this.runs ? RUN : STEP;
      if (way !== m.way) { m.way = way; m.since = 0; }
      m.since += dt;
      let left = dt * (this.runs ? 2 : 1) / 0.6; // a tick of the game is 0.6 seconds
      while (left > 0 && m.path.length) { const [x, y] = m.path[0], dx = x - m.fx, dy = y - m.fy, d = Math.hypot(dx, dy); if (d > 0.01) { const to = Math.atan2(dx, dy) + Math.PI; m.yaw += Math.atan2(Math.sin(to - m.yaw), Math.cos(to - m.yaw)) * Math.min(1, dt * 14); } if (d <= left) { m.fx = m.x = x; m.fy = m.y = y; m.path.shift(); left -= d; } else { m.fx += dx / d * left; m.fy += dy / d * left; left = 0; } }
      if (!m.path.length) view.area = null;
      const tile = S.land.at(1, m.x, m.y), floor = m.level + (S.land.flags[tile] & BRIDGE ? 1 : 0), high = S.land.high(Math.min(3, floor), m.fx + 0.5, m.fy + 0.5);
      view.above = !(S.land.flags[S.land.at(floor, m.x, m.y)] & 4); // under a roof one does not see what is above
      Object.assign(view.camera, { x: m.fx + 0.5, y: m.fy + 0.5, h: high + 1 });
      S.people2([{ id: BODY, stance: PLAYER, way, time: m.since * 1000, x: m.fx + 0.5, y: m.fy + 0.5, h: high, yaw: m.yaw, level: 0 }]);
    },
    key(e) { if (e.key === 'Escape') { S.use('select'); return true; } },
    panel() { return [title('Walk around'), h('p', {}, 'This is how players see your map: from close by, and with the fog of its sky.'), h('p.muted', {}, 'Click on the ground or on the small map to walk. Walls and water stop you, as in the game. Ladders and portals work too.'), choice([[true, 'Run'], [false, 'Walk']], this.runs, v => { this.runs = v; }), h('button.main', { onclick: () => S.use('select') }, 'Back to building')]; },
  };
  return T;
}
