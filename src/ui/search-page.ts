/** Find: what is near, galaxies, planets and what was visited, and whatever a word or a question leads to. It comes with the engine. */
import type { Hit } from '../search/find';
import { SearchClient, type Port } from '../search/worker';
import type { Digicam } from './digicam';
import type { Engine } from './engine';
import { brackets, dotted, toDots, type Frame, type Zone } from './paint';
import type { Picture, Row, Sign } from './rows';
import * as say from './say';
import { BLACK, FAINT, GREEN, GREY, WHITE, fit, ink, measure, type Dots } from './screen';
import { len } from './travel';

const M_PER_PC = 3.0856775814913673e16, WIDE = 42, HIGH = 15;
const capital = (t: string) => t[0]!.toUpperCase() + t.slice(1);
/** What each tab offers to look for: the words on the line, and the question they ask. */
const WORLDS = [['Ringed planets', 'ringed planet', 'giant'], ['Seas', 'ocean world', 'sea'], ['Ice', 'ice world', 'ice'], ['Lava', 'lava world', 'lava'], ['Rock', 'rock world', 'rock'], ['Gas giants', 'gas giant', 'giant'], ['Moons', 'moon', 'moon']] as const;
const GALAXIES = [['Spiral', 'spiral'], ['Barred', 'barred spiral'], ['Lens', 'lenticular'], ['Elliptical', 'elliptical'], ['Irregular', 'irregular'], ['Merging', 'merger']] as const;
export class SearchPage {
  client: SearchClient | null = null;
  private seed = 0; private asked = ''; private hits: Hit[] = []; private note = ''; private page: unknown = null;
  constructor(private readonly m: Digicam, private readonly port: () => Port | null = () => typeof Worker === 'undefined' ? null : new Worker(new URL('../search/worker.ts', import.meta.url), { type: 'module' }) as unknown as Port) {}
  readonly tabs = ['Near', 'Galaxies', 'Planets', 'Visited'];

  // ---------------------------------------------------------------- asking

  /** Tells the worker where one is, once each time the page opens. */
  private begin() {
    const e = this.m.engine!;
    if (this.page === this.m.page) return;
    this.page = this.m.page; this.asked = ''; this.hits = []; this.note = '';
    if (!this.client || this.seed !== e.universe) { this.client?.close(); const port = this.port(); this.client = port && new SearchClient(port, this.seed = e.universe); }
    this.client?.scenes(e.scenes.map(s => ({ id: s.id, label: e.nameOf(s), seed: s.params.seed ?? 1 })));
    this.client?.move(e.surroundings());
  }
  private ask(text: string, most: number) {
    if (this.asked === text) return;
    this.asked = text; this.hits = []; this.note = '';
    if (!text || !this.client) { this.client?.stop(); return; }
    void (async () => {
      try { for await (const x of this.client!.ask(text, { max: most })) { if (this.asked !== text) return; if ('note' in x) this.note = x.note; else { this.hits.push(x); const p = this.m.page; if (this.hits.length === 1 && p === this.page && p!.row < 0 && !this.m.rows().length) p!.row = 0; } this.m.touch(); } }
      catch (e) { console.error(e); if (this.asked === text) { this.note = 'Search failed'; this.m.touch(); } }
    })();
  }

  // ---------------------------------------------------------------- lines

  private shut(sound = true) { this.m.closePage(); if (sound) this.m.sound('ok'); }
  private ball(t: { id: string; name: string; distance: number }): Row { const e = this.m.engine!; return { id: 'go-' + t.id, name: t.name, lead: e.name() === t.name ? 'Here' : say.length(t.distance), sign: e.signOf(t.id), goal: t.id, run: () => this.m.goTo(t.id, t.name), does: 'Go' }; }
  private hit(h: Hit, i: number): Row {
    const e = this.m.engine!, w = h.where, star = w.star, id = 'hit-' + i;
    // The galaxies of the catalogue are of one kind or another; a star's worlds are of theirs.
    const sign: Sign = star ? /dwarf|star/.test(h.kind) ? { kind: 'star', heat: h.kind } : { kind: /moon/.test(h.kind) ? 'moon' : /gas|hot giant/.test(h.kind) ? 'giant' : /ice giant/.test(h.kind) ? 'neptune' : /ocean/.test(h.kind) ? 'sea' : /ice/.test(h.kind) ? 'ice' : /lava/.test(h.kind) ? 'lava' : /comet/.test(h.kind) ? 'comet' : 'rock' } : { kind: /elliptical|compact/.test(h.kind) ? 'elliptical' : /lenticular/.test(h.kind) ? 'lens' : /irregular|clumpy|merger/.test(h.kind) ? 'irregular' : 'spiral' };
    return { id, name: h.name, lead: h.distance === null ? capital(h.kind) : h.distance === 0 && !star ? 'Here' : say.length(h.distance * M_PER_PC), sign, says: h.kind, run: () => { this.shut(); if (!e.goWhere(w)) return this.m.tell('No way there', 'amber'); this.m.mode = e.mode; this.m.tell(h.name); }, does: 'Go' };
  }
  private kinds(list: readonly (readonly [string, string, string?])[]): Row[] { return list.map(([name, q, sign], i): Row => ({ id: 'kind-' + q, name, sign: { kind: (sign ?? (q === 'elliptical' ? q : q === 'lenticular' ? 'lens' : /spiral/.test(q) ? 'spiral' : 'irregular')) as Sign['kind'], ring: q.startsWith('ringed') }, apart: !i, run: () => { this.m.sound('ok'); this.m.typed(q); }, does: 'Find' })); }
  /** A scene of the list, with what it is before its name. */
  scene(r: Row): Row { const t = r.text ?? '', n = r.name + ' ' + t; return { ...r, lead: r.name.startsWith(t) || r.name.endsWith(t.toLowerCase()) ? undefined : t, text: undefined, sign: { kind: /lliptical/.test(n) ? 'elliptical' : /lack hole/.test(t) ? 'hole' : /system|Star|Seed/.test(t) ? 'star' : /enticular/.test(n) ? 'lens' : /rregular|erg|lash/.test(n) ? 'irregular' : 'spiral' } }; }
  visited(p: Picture): Row { return { id: 'visited-' + p.id, name: p.name, lead: say.date(p.when, false), sign: { kind: 'picture', image: p.small }, run: () => this.m.openPicture(p), does: 'Go' }; }
  /** The things of the tab, while nothing is typed. */
  start(tab: number, scenes: () => Row[]): Row[] {
    this.begin();
    const e = this.m.engine!, near = e.targets();
    if (tab === 3) { this.ask('', 0); return this.m.pictures.map(p => this.visited(p)); }
    if (tab === 1) { this.ask('', 0); return [...scenes().filter(r => e.scenes.some(s => 'scene-' + s.id === r.id)).map((r, i) => this.scene({ ...r, apart: !i })), ...(e.session.universe?.ready ? this.kinds(GALAXIES) : [])]; }
    if (tab === 2) { this.ask('', 0); return [...near.filter(t => t.kind !== 'Star' && t.kind !== 'Black hole').map(t => this.ball(t)), ...this.kinds(WORLDS)]; }
    if (near.length) { this.ask('', 0); return near.map(t => this.ball(t)); }
    this.ask('nearest star', 12); return this.hits.map((h, i) => this.hit(h, i));
  }
  /** What the catalogue and the stars at hand have for these words; of the system one is in, the things themselves. */
  found(text: string): Row[] {
    this.begin(); this.ask(text.length > 1 ? text : '', 24);
    const e = this.m.engine!, here = e.surroundings().star, near = new Map(e.targets().map(t => [t.id, t])), out = this.hits.map((h, i) => { const w = h.where, t = w.star && here && w.star.seed === here.seed ? near.get(w.body ?? '') : undefined; return t ? this.ball(t) : this.hit(h, i); });
    return this.note && !/^Looked|^Among/.test(this.note) && this.note !== 'Nothing found' ? [...out, { id: 'note', name: this.note, head: true }] : out;
  }
  /** Of the things at hand. */
  near(): Row[] { return this.m.engine!.targets().map(t => this.ball(t)); }

  // ---------------------------------------------------------------- drawing

  /** Distance, name, small picture. A place on the ground has its height at the end instead. */
  line(d: Dots, r: Row, i: number, y: number, left: number, f: Frame, z: Zone[]) {
    const m = this.m, on = m.page!.row === i, tail = r.sign ? WIDE : r.text ? measure(r.text) : 0, X = f.right - tail;
    if (r.sign) { d.rect(X, y - 4, WIDE, HIGH, BLACK); draw(d, r.sign, X, y - 4); d.frame(X, y - 4, WIDE, HIGH, on ? GREEN : FAINT); } else if (r.text) d.text(r.text, X, y);
    const lead = r.lead ?? '', end = X - 6, name = fit(r.name, end - left - (lead ? measure(lead) + 8 : 0)), w = measure(name), x = end - w;
    if (on) { d.rect(x - 3, y - 2, w + 6, 12, WHITE); d.text(name, x, y, BLACK); } else d.text(name, x, y, r.lit ? GREEN : WHITE);
    const from = lead ? d.textEnd(lead, x - 7, y, on ? WHITE : GREY) : x;
    z.push({ id: 'row-' + r.id, label: [r.name, lead || r.text, r.says].filter(Boolean).join(', '), x: from - 3, y: y - 5, w: f.right - from + 6, h: 17, on: r.lit, act: () => { m.choose(i); m.press('set'); } });
  }
  /** What is lit in the list, where it stands in the scene; an arrow at the edge where it is out of the picture. */
  mark(d: Dots, e: Engine, f: Frame) {
    const r = this.m.rows()[this.m.page!.row]; if (!r) return;
    if (r.spot) {
      const [lat, lon] = r.spot, net = e.netAt(lat, lon); if (!net) return;
      for (const l of net.lines) dotted(d, l.map(p => { const s = net.sees(p) ? e.project(p) : null; return s && toDots(d, e, s); }), WHITE);
      const s = net.sees(net.at) ? e.project(net.at) : null; if (s) { const [x, y] = toDots(d, e, s); brackets(d, x, y, 7, 7, 3); }
      return;
    }
    const b = r.goal && e.sphere(r.goal); if (!b) return;
    const s = e.project(b.position), p = s && toDots(d, e, s);
    if (p && p[0] >= 0 && p[1] >= 0 && p[0] < d.w && p[1] < d.h) { const h = Math.max(9, e.size(r.goal!) * d.h + 5); if (h < d.h * .48) brackets(d, p[0], p[1], h, h * .85, Math.min(7, h * .5)); return; }
    // Towards it, from the middle to the edge of the picture; never under the list or the wheel.
    const way = e.towards(b.position), k = len([way[0], way[1], 0]) || 1, ux = way[0] / k, uy = way[1] / k, t = Math.min((d.w / 2 - 14) / Math.max(1e-6, Math.abs(ux)), (d.h / 2 - 14) / Math.max(1e-6, Math.abs(uy)));
    const x = Math.round(d.w / 2 + ux * t), y = Math.round(Math.min(x > f.cx - 230 ? f.cy - 72 : d.h, d.h / 2 + uy * t));
    // It points straight out of the side that it stands at; where on that side says the rest.
    const flat = Math.abs(ux) * (d.h / 2 - 14) >= Math.abs(uy) * (d.w / 2 - 14), s1 = Math.sign(flat ? ux : uy) || 1;
    for (let a = 0; a <= 9; a++) for (let c = -Math.round((9 - a) * .75); c <= Math.round((9 - a) * .75); c++) { const o = s1 * (a - 4); d.dot(flat ? x + o : x + c, flat ? y + c : y + o, GREEN); }
    const w = measure(r.name); if (ux > 0) d.text(r.name, x - 12 - w, y - 4, GREEN); else d.text(r.name, x + 12, y - 4, GREEN);
  }
}

// ---------------------------------------------------------------- the small pictures

const dust = (i: number, j: number) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5; return n - Math.floor(n); };
const grey = (v: number, c: readonly [number, number, number]) => ink('#' + c.map(x => Math.round(Math.min(1, Math.max(0, x * v)) * 255).toString(16).padStart(2, '0')).join(''));
const SKIN: Record<string, readonly [number, number, number]> = { rock: [.68, .56, .46], cloud: [.95, .85, .62], sea: [.36, .6, .92], ice: [.86, .93, 1], neptune: [.45, .68, .95], giant: [.95, .8, .58], soot: [.38, .34, .32], lava: [.95, .4, .16], moon: [.74, .74, .72], comet: [.8, .92, 1], hole: [1, .62, .28] };
const HEAT: Record<string, readonly [number, number, number]> = { 'red dwarf': [1, .55, .32], 'giant star': [1, .62, .36], 'white star': [.92, .95, 1], 'blue star': [.68, .8, 1] };
/** A sign of the kind of thing, in 42 by 15 dots: a ball in the light of its sun, a star, a galaxy, or the picture that was taken. */
export function draw(d: Dots, s: Sign, x: number, y: number) {
  if (s.kind === 'hole') { for (let j = 1; j < HIGH - 1; j++) for (let i = 1; i < WIDE - 1; i++) { const u = i - 20.5, v = j - 7, r = Math.hypot(u, v), o = Math.hypot(u / 16, v / 1.8); if (r >= 3.4 && r < 4.6 || o < 1 && (r >= 3.4 || v > .4)) d.dot(x + i, y + j, grey(r < 4.6 ? 1 : 1.2 - o, SKIN.hole!)); } return; }
  if (s.kind === 'picture') { if (s.image) d.insets.push({ image: s.image, x: x + 1, y: y + 1, w: WIDE - 2, h: HIGH - 2 }); return; }
  const cx = 20.5, cy = 7, put = (i: number, j: number, v: number, c: readonly [number, number, number]) => { if (v > .06) d.dot(x + i, y + j, grey(v, c)); };
  const star = s.kind === 'star', galaxy = s.kind === 'spiral' || s.kind === 'elliptical' || s.kind === 'lens' || s.kind === 'irregular', skin = star ? HEAT[s.heat ?? ''] ?? [1, .93, .78] : SKIN[s.kind] ?? SKIN.rock!, sun = s.sun ?? [-.6, -.35, .7];
  for (let j = 1; j < HIGH - 1; j++) for (let i = 1; i < WIDE - 1; i++) {
    const u = i - cx, v = j - cy, r = Math.hypot(u, v);
    if (galaxy) {
      const a = Math.hypot(u / (s.kind === 'elliptical' ? 9 : 15), v / (s.kind === 'lens' ? 3 : 6)), t = Math.atan2(v / 6, u / 15), core = Math.exp(-(r * r) / (s.kind === 'elliptical' ? 20 : 7));
      const arm = s.kind === 'spiral' ? .3 + .7 * Math.max(0, Math.cos(2 * t - 6.5 * a)) ** 2 : s.kind === 'irregular' ? dust(i, j) : 1;
      put(i, j, core + Math.max(0, 1 - a) * arm, s.kind === 'elliptical' || s.kind === 'lens' ? [1, .88, .72] : r < 3 ? [1, .92, .8] : [.78, .87, 1]); continue;
    }
    if (star) { put(i, j, r < 3 ? 1 : 2 / (r * r) + (Math.min(Math.abs(u), Math.abs(v)) < .6 && r < 6.5 ? .4 : 0), skin); continue; }
    const R = s.kind === 'moon' ? 4 : s.ring ? 4.6 : 5.5, z = R * R - r * r;
    if (s.ring) { const e = Math.hypot(u, v * 3.2 + u * .35); if (e > 6.5 && e < 12 && (z < 0 || v * 3.2 + u * .35 > 0)) { put(i, j, .8, [.95, .86, .7]); continue; } }
    if (z >= 0) { const l = Math.max(0, (u * sun[0]! + v * sun[1]! + Math.sqrt(z) * sun[2]!) / R); put(i, j, Math.max(.12, l) * (s.kind === 'giant' ? .85 + .15 * Math.cos(v * 2) : .9 + .2 * dust(i, j)), skin); }
    else if (s.kind === 'comet' && u > 0) put(i, j, Math.exp(-Math.abs(v) - u / 5), skin);
  }
}
