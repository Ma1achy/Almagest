/**
 * Choosing a camera, or a film for the one in use, by pictures: a sheet of one scene taken with each of them, the lit one large, two beside each other with a line to draw across. What is seen through the window can
 * take the place of the scene; Back undoes that. Words as chips narrow the sheet. It comes with the engine.
 */
import type { ObsState } from '../photometric/types';
import type { FilmId } from '../photometric/film/device';
import { rigOf } from '../photometric/film/rig';
import { WORDS, cameras, films, type Choice } from './camera-list';
import type { CameraPage } from './camera-page';
import type { Digicam, Dir, Duty } from './digicam';
import { cap, room, type Frame, type Laid } from './paint';
import type { Row } from './rows';
import { Samples } from './samples';
import { BLACK, GREEN, GREY, WHITE, fit, measure, type Box, type Dots } from './screen';
import { Sift, grouped, type Entry, type Word } from './sift';
import { drawField, drawLines, type Chip } from './tag-draw';
import type { OwnCamera } from './own-cameras';

/** A sign for each kind, until its picture is there. */
const SIGNS: Record<string, string> = {
  camera: '......#####/.....#######/##################/#.......##.......#/#......#..#...##.#/#.....#.##.#.....#/#.....#.##.#.....#/#......#..#......#/#.......##.......#/##################',
  instant: '....########/...#........#/..#..##......#/.#...##....#..#/#.....#####....#/#....#.....#...#/#.....#####....#/################/#..............#/################',
  cine: '...###...###/..#...#.#...#/..#...#.#...#/...###...###/.#############..##/.#...........#.#.#/.#...........##..#/.#...........##..#/.#...........#.#.#/.#############..##',
  digital: '.....######/################/#..............#/#.....####..##.#/#....#....#....#/#...#..##..#...#/#...#..##..#...#/#....#....#....#/#.....####.....#/################',
  ground: '......#####/....##..#..##/...#...#.....#/..#...#.......#/..#..#........#/.#...#.........#/.#..#..........#/.###############/.#.............#/.###############',
  space: '##....########....##/##....#......#....##/##.####......####.##/##.#..#......#..#.##/##.####......####.##/##....#......#....##/##....########....##/.......#....#/......#......#',
  eye: '......#####/....##.....##/..##...###...##/.#....#####....#/#....##.####....#/.#....#####....#/..##...###...##/....##.....##/......#####',
  ideal: '........#/........#/....#...#...#/.....#..#..#/......#####/#######...#######/......#####/.....#..#..#/....#...#...#/........#/........#',
  film: '################/#.#.#.#.#.#.#.##/################/#..............#/#..............#/#..............#/#..............#/################/#.#.#.#.#.#.#.##/################',
};
const REST_MS = 350, KEPT = 'almagest.camera.lately', GAP = 6;
interface Line extends Entry { kind: string; /** The name of its picture (samples.ts). */ sample: string }
/** What one line of the sheet holds: a heading, or frames by their row. */
type Strip = { head: string } | { at: number[] };
type Seen = { obs: ObsState; camera: object; bands: unknown };

export class ChoosePage {
  readonly sift: Sift;
  private lately: string[] = []; private liked = new Set<string>();
  readonly samples: Samples;
  /** The one the lit one is held against, by its line; how far the line between them is drawn; the view through the window in place of the scene. */ private against = ''; private cut = .5; private live = false;
  private page: unknown = null; private made: { key: string; lines: Line[] } | null = null; private lit = '';
  constructor(private readonly m: Digicam, private readonly camera: CameraPage) {
    this.samples = new Samples(() => m.touch());
    this.sift = new Sift(() => { const p = m.page; if (p) { p.row = Math.max(0, Math.min(p.row, 0)); p.top = 0; } this.made = null; m.touch(); });
    try { const x = JSON.parse(m.out.store?.getItem(KEPT) ?? '{}') as { lately?: unknown; liked?: unknown }, l = (v: unknown) => Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string').slice(0, 200) : []; this.lately = l(x.lately); this.liked = new Set(l(x.liked)); } catch { /* none yet */ }
  }
  private keep() { try { this.m.out.store?.setItem(KEPT, JSON.stringify({ lately: this.lately, liked: [...this.liked] })); } catch { /* for this visit */ } }
  private get ofFilm() { return this.m.page?.id === 'films'; }
  /** Is this the page that is open? */ get on() { const p = this.m.page; return p?.id === 'devices' || p?.id === 'films'; }

  // ---------------------------------------------------------------- what there is

  private look(): Seen { const s = this.m.engine!.session; return { obs: structuredClone(s.obs), camera: structuredClone(s.camera), bands: [...s.customBands] }; }
  private put(x: Seen) { const s = this.m.engine!.session, size = { width: s.camera.width, height: s.camera.height }; for (const [to, from] of [[s.obs, x.obs], [s.camera, x.camera]] as const) { for (const k of Object.keys(to)) Reflect.deleteProperty(to, k); Object.assign(to, structuredClone(from)); } Object.assign(s.camera, size); s.customBands = [...x.bands as string[]] as typeof s.customBands; s.syncInstrument(); this.m.engine!.changed(); }
  /** One line: how it is tried on, and how it is taken. */
  private line(id: string, entry: Entry, kind: string, sample: string, use: () => void): Line {
    const m = this.m, e = m.engine!, S = e.session, words = [...entry.words ?? [], ...this.liked.has(id) ? ['favourite'] : [], ...this.lately.includes(id) ? ['lately'] : []], wear = () => { use(); S.customBands = [...S.obs.bandIds]; };
    return { ...entry, words, kind, sample, attempt: () => { const was = this.look(); wear(); e.changed(); return () => this.put(was); },
      row: { ...entry.row, id, image: entry.row.image ?? (() => this.samples.get(sample, 'small')), run: () => { this.sift.leave(); m.sound('ok'); e.history.edit(wear); this.lately = [id, ...this.lately.filter(x => x !== id)].slice(0, 6); this.keep(); e.changed(); this.sift.keep(); m.touch(); } } };
  }
  private own(c: OwnCamera): Line {
    const picture = c.picture, film = !!c.obs.filmDevice; let image: HTMLImageElement | undefined; if (picture && typeof Image !== 'undefined') { image = new Image(); image.onload = () => this.m.touch(); image.src = picture; }
    return this.line('mine-' + c.name, { words: ['mine', film ? 'film camera' : 'ideal'], row: { id: '', name: c.name, group: 'Mine', lead: film ? this.m.engine!.film.stockName(c.obs.filmDevice as FilmId) : undefined, does: 'Choose', lit: this.m.engine!.session.obs.ownCamera === c.name, ...image ? { image: () => image!.complete && image!.width ? image : undefined } : {} } }, film ? 'camera' : 'ideal', film ? 'film ' + c.obs.filmDevice : 'camera ' + c.name, () => this.camera.mine.use(this.m.engine!.session, c));
  }
  private lines(): Line[] {
    const m = this.m, e = m.engine!, S = e.session, key = [this.ofFilm, this.lately.join(), this.liked.size, this.camera.mine.list.length, JSON.stringify([S.obs.filmDevice, S.obs.surveyPreset, S.obs.cameraPreset, S.obs.look, S.obs.tonemapMode, S.obs.pressProcessing, S.obs.darkMatter, S.obs.viewSurveyMode, S.obs.ownCamera])].join('/');
    // While one is tried on the list stays as it was: it is about the camera that is in use.
    if (this.made && (this.tried || this.made.key === key)) return this.made.lines;
    const list = this.ofFilm ? films(e).map(x => this.line(x.entry.row.id, x.entry, 'film', 'film ' + stockOf(x.film), () => { e.film.useFilm(S, x.film); }))
      : [...this.camera.mine.list.map(c => this.own(c)), ...cameras(e).map((c: Choice) => this.line(c.row.id, c, c.kind, sampleOf(c), () => e.film.useDevice(S, c.device!)))];
    if (S.obs.ownCamera) for (const l of list) if (!l.row.id.startsWith('mine-')) l.row.lit = false;
    this.made = { key, lines: list }; return list;
  }
  private get tried() { return !!this.trying; } private trying = '';
  /** What stands in the list, with its headings. */
  rows(): Row[] {
    const all = this.lines(), s = this.sift; s.words = WORDS; if (s.q || s.chips.length) return grouped(this.counted(s.best(all)));
    const late = this.lately.flatMap(id => all.filter(l => l.row.id === id)).slice(0, 4).map(l => ({ ...l.row, id: 'lately-' + l.row.id, group: 'Lately' })), auto = this.camera.automatic();
    return grouped([{ ...auto, group: 'Lately', lead: 'Each scene in its own' }, ...late, ...this.counted(all.map(l => l.row))]);
  }
  private counted(rows: readonly Row[]): Row[] { const n = new Map<string, number>(); for (const r of rows) n.set(r.group ?? '', (n.get(r.group ?? '') ?? 0) + 1); return rows.map(r => r.group ? { ...r, group: `${r.group}  ${n.get(r.group)}` } : r); }
  private of(r: Row | undefined): Line | undefined { return r && this.lines().find(l => l.row.id === r.id.replace(/^lately-/, '')); }

  // ---------------------------------------------------------------- the hands

  type(q: string) { this.sift.type(q); }
  /** Backspace in the empty field. */ erase(): boolean { return this.sift.dropLast(); }
  /** The words to offer: those that what is typed may mean, or those that tell most apart here. */
  private offered(): Chip[] {
    const s = this.sift, all = this.lines(), open = new Set(s.open(all).map(w => w.id)), near = s.q ? s.meant().filter(w => open.has(w.id)) : [], n = s.best(all).length;
    const rest = near.length ? near : WORDS.filter(w => open.has(w.id) && !s.has(w.id) && !s.isNot(w.id)).map(w => ({ w, c: s.count(all, w) })).filter(x => x.c > 0 && x.c < n).sort((a, b) => ORDER.indexOf(a.w.of!) - ORDER.indexOf(b.w.of!)).map(x => x.w);
    const at = this.m.page?.row === -1 ? this.chip : -1; return rest.slice(0, 14).map((w: Word, i) => ({ id: w.id, name: w.name, count: String(s.count(all, w)), lit: i === at }));
  }
  private chip = 0;
  like() { const m = this.m, l = this.of(m.rows()[m.page!.row]); if (!l) return m.sound('no'); const id = l.row.id; if (!this.liked.delete(id)) this.liked.add(id); this.keep(); this.made = null; m.sound('ok'); m.touch(); }
  duty(): Record<Dir, Duty> {
    const m = this.m, p = m.page!, rows = this.rows(), chips = this.offered(), first = rows.findIndex(r => !r.head), next = (d: number) => { let i = p.row + d; while (rows[i]?.head) i += d; return rows[i] ? i : null; }, to = (i: number) => () => { p.row = i; m.sound('move'); m.touch(); };
    if (p.row < 0) { const c = chips[this.chip = Math.min(this.chip, Math.max(0, chips.length - 1))], go = (i: number) => () => { this.chip = i; m.sound('move'); m.touch(); }; return { left: ['', this.chip > 0 ? go(this.chip - 1) : null], right: ['Next', this.chip < chips.length - 1 ? go(this.chip + 1) : null], up: ['', null], down: ['Down', first >= 0 ? to(first) : null], set: ['Add', c ? () => { this.sift.press(c.id); this.sift.type(''); p.row = -1; m.sound('ok'); } : null] }; }
    const left = next(-1), on = next(1), up = this.over(-1), down = this.over(1);
    return { left: ['', left !== null ? to(left) : null], right: ['Next', on !== null ? to(on) : null], up: ['', up !== null ? to(up) : chips.length ? to(-1) : null], down: ['Down', down !== null ? to(down) : null], set: rows[p.row] && !rows[p.row]!.head ? ['Choose', () => { rows[p.row]!.run!(); m.closePage(); m.touch(); }] : ['', null] };
  }
  /** The lit frame has rested: with the window open the picture is seen through it. */
  private rest() {
    const m = this.m, r = m.rows()[m.page?.row ?? -1], id = this.live && r && !r.head ? r.id : ''; if (id === this.lit) return; this.lit = id;
    m.later('try-on', id ? REST_MS : 0, () => {
      if (!this.on || this.lit !== id) return; const l = this.of(r); if (this.trying && this.trying !== id) { this.sift.leave(); this.trying = ''; }
      if (l && !l.row.lit && id) { this.trying = id; this.sift.rest(l); } m.touch();
    });
  }
  /** Holds the lit one against the next; once more lets go. */
  compare() { const m = this.m, l = this.of(m.rows()[m.page!.row]); if (!l) return m.sound('no'); this.against = this.against ? '' : l.row.id; this.cut = .5; this.live = false; m.sound('ok'); m.touch(); }
  /** What is seen through the window, or the scene. */
  window() { const m = this.m; this.live = !this.live; this.against = ''; this.lit = '-'; if (!this.live) { this.sift.leave(); this.trying = ''; } m.sound('ok'); m.touch(); }
  /** The page is gone, by whatever way: what was tried on goes with it. Called with every drawing. */
  follow() { if (this.on) { if (this.page !== this.m.page) { this.page = this.m.page; this.made = null; this.fresh = true; this.sift.clear(); this.m.page!.row = Math.max(this.rows().findIndex(r => !r.head), this.rows().findIndex(r => r.lit)); this.lit = '-'; this.against = ''; this.live = false; } return; } if (this.page) { this.page = null; this.lit = ''; this.trying = ''; this.sift.leave(); this.made = null; } }

  // ---------------------------------------------------------------- the sheet

  private cols = 4; /** Just opened: the one in use stands at the top. */ private fresh = false;
  private strips(rows: readonly Row[]): Strip[] { const out: Strip[] = []; let l: number[] | null = null; rows.forEach((r, i) => { if (r.head) { out.push({ head: r.name }); l = null; } else { if (!l || l.length === this.cols) out.push({ at: l = [] }); l.push(i); } }); return out; }
  /** The frame above or below, or null. */
  private over(d: number): number | null { const row = this.m.page!.row, s = this.strips(this.rows()).filter((x): x is { at: number[] } => 'at' in x), i = s.findIndex(x => x.at.includes(row)), to = s[i + d]; return i < 0 || !to ? null : to.at[Math.min(to.at.length - 1, s[i]!.at.indexOf(row))]!; }

  draw(d: Dots, f: Frame, laid: Laid) {
    const m = this.m, p = m.page!, z = laid.zones, low = f.form === 'low', upright = f.form === 'upright', touch = m.hand === 'touch', finger = touch ? 27 : 0, all = this.rows(), begun = z.length, own = this.camera.ownFoot(f);
    // The large one: at the left, or on top where the screen stands.
    const big: Box = upright ? { x: 0, y: 0, w: f.W, h: Math.round(f.W * 2 / 3) } : low ? { x: 12, y: 14, w: Math.round((f.H - 62) * 1.5), h: f.H - 62 } : { x: 25, y: 52, w: Math.min(384, f.right - 25 - 318), h: 0 }; if (!big.h) big.h = Math.round(big.w * 2 / 3);
    const x0 = upright ? 10 : big.x + big.w + (low ? 14 : 18), right = upright ? f.W - 12 : own ? f.W - Math.max(14, f.inset.r + 4) : f.right, most = right - x0; this.cols = most > 260 ? 4 : 3;
    if (!this.live) this.large(d, big, laid); this.under(d, big, all[p.row], laid);
    let y = upright ? big.y + big.h + 40 : low ? 14 : 50; const chips = this.sift.chips.map(c => ({ id: c.word.id, name: c.word.name, on: !c.not, not: c.not }));
    y = drawField(d, chips, this.sift.q, right, y, most, z, this.sift, this.ofFilm ? 'Film' : 'Camera', finger); y = drawLines(d, this.offered(), right, y + 2, most, low || upright ? 1 : 2, z, this.sift, finger) + 4;
    if (!all.some(r => !r.head)) { const e = this.sift.empties(this.lines()); d.textEnd(e ? 'Nothing with ' + e.name : 'Nothing like that', right, y + 6, GREY); }
    const w = Math.floor((most - GAP * (this.cols - 1)) / this.cols), h = Math.round(w * 2 / 3), strips = this.strips(all), foot = own ? f.H - f.inset.b - 26 : upright ? f.bottom : low ? f.bottom + 2 : f.bottom + 8, step = h + (low || upright ? 14 : 16), high = (s: Strip | undefined) => !s ? 0 : 'head' in s ? 14 : step;
    const last = (from: number) => { let sum = 0, i = from; while (i < strips.length && (sum += high(strips[i])) <= foot - y) i++; return i; };
    if (p.row >= 0) { const at = strips.findIndex(s => 'at' in s && s.at.includes(p.row)), want = at > 0 && 'head' in strips[at - 1]! ? at - 1 : at; if (this.fresh) { this.fresh = false; p.top = want; } if (want < p.top) p.top = want; while (last(p.top) <= at && p.top < at) p.top++; }
    p.top = Math.min(Math.max(0, p.top), Math.max(0, strips.length - 1)); const start = y, end = last(p.top);
    for (const s of strips.slice(p.top, end)) {
      if ('head' in s) { d.text(fit(s.head, most), x0, y + 3, GREY); y += 14; continue; }
      s.at.forEach((i, k) => this.frame(d, all[i]!, i, { x: x0 + k * (w + GAP), y, w, h }, laid)); y += step;
    }
    if (p.top > 0) d.icon('tri-up', right + 5, start + 2, GREY); if (end < strips.length) d.icon('tri-down', right + 5, y - 20, GREY);
    laid.list = { x: x0 - 4, y: start - 4, w: most + 8, h: foot - start + 8 }; const mine = z.slice(begun), top = Math.min(...mine.map(b => b.y)); laid.areas.push(room({ x: x0, y: top, w: most, h: foot - top }), room(big));
    this.rest();
  }
  private picture(d: Dots, l: Line | undefined, size: 'small' | 'large', b: Box, from = 0, to = 1) {
    const image = l && (this.samples.get(l.sample, size) ?? this.samples.get(l.sample, 'small')); if (image) { d.insets.push({ image, x: b.x, y: b.y, w: b.w, h: b.h, fine: size === 'large', from, to }); return; }
    const sign = SIGNS[l?.kind ?? 'ideal'] ?? SIGNS.ideal!, art = sign.split('/'), k = size === 'large' ? 3 : 1, w = Math.max(...art.map(a => a.length)) * k, x = Math.round(b.x + b.w * (from + to) / 2 - w / 2); d.rows(sign, x, Math.round(b.y + (b.h - art.length * k) / 2), GREY, k);
  }
  private frame(d: Dots, r: Row, i: number, b: Box, laid: Laid) {
    const m = this.m, p = m.page!, on = i === p.row, l = this.of(r), name = fit(short(r.name), b.w), held = !!this.against && this.against === l?.row.id; this.picture(d, l, 'small', b);
    if (on || held) { d.frame(b.x - 2, b.y - 2, b.w + 4, b.h + 4, on ? GREEN : WHITE); d.frame(b.x - 1, b.y - 1, b.w + 2, b.h + 2, BLACK); }
    d.text(name, b.x, b.y + b.h + 4, on ? GREEN : r.lit ? GREEN : WHITE); if (l && this.liked.has(l.row.id)) d.icon('tri-set', b.x + b.w - 6, b.y + 2, WHITE);
    laid.zones.push({ id: 'row-' + r.id, label: [r.name, r.lead].filter(Boolean).join(', '), x: b.x - 2, y: b.y - 2, w: b.w + 4, h: b.h + 16, on: r.lit, act: () => { const again = p.row === i; p.row = i; if (again) m.press('set'); else { m.sound('move'); m.touch(); } } });
  }
  /** The lit one large; held against another, that one at the left of a line that can be drawn across. */
  private large(d: Dots, b: Box, laid: Laid) {
    const m = this.m, l = this.of(m.rows()[Math.max(0, m.page!.row)]) ?? this.lines().find(x => x.row.lit), other = this.against ? this.lines().find(x => x.row.id === this.against) : undefined; if (!l) return;
    if (!other) { this.picture(d, l, 'large', b); return; }
    this.picture(d, l, 'large', b, this.cut, 1); this.picture(d, other, 'large', b, 0, this.cut); const X = Math.round(b.x + b.w * this.cut), Y = b.y + Math.round(b.h / 2);
    d.rect(X, b.y, 1, b.h, WHITE); d.icon('arm-left', X - 9, Y - 4); d.icon('arm-right', X + 5, Y - 4); d.text(fit(short(other.row.name), b.w * this.cut - 8), b.x + 5, b.y + 6); const name = fit(short(l.row.name), b.w * (1 - this.cut) - 8); d.textEnd(name, b.x + b.w - 5, b.y + 6, GREEN);
    laid.zones.push({ id: 'cut', label: 'Line between the two', x: b.x, y: b.y, w: b.w, h: b.h, act: () => {}, slide: x => { this.cut = Math.min(.98, Math.max(.02, x)); m.stirred(); m.touch(); } });
  }
  /** Under it: its name, what matters of it, and what can be done. */
  private under(d: Dots, b: Box, r: Row | undefined, laid: Laid) {
    const m = this.m, y = b.y + b.h + 9; if (!r || r.head) return; const name = fit(r.name, b.w - 20), w = measure(name), x = b.x + (b.x ? 3 : 13); d.rect(x - 3, y - 2, w + 6, 12, WHITE); d.text(name, x, y, BLACK); if (r.lead) d.text(fit(r.lead, b.x + b.w - x - w - 12), x + w + 10, y, GREY);
    let X = x; const Y = y + 17, keys = m.hand === 'keys'; for (const [id, sign, text, on, act] of [['compare', keys ? 'Tab' : m.sign('before'), 'Compare', !!this.against, () => this.compare()], ['window', keys ? 'Shift Enter' : m.sign('look'), this.live ? 'Test scene' : 'In the window', this.live, () => this.window()]] as const) {
      const from = X; if (m.hand !== 'touch' && sign) X += cap(d, sign, X, Y - 2) + 4; X = d.text(text, X, Y, on ? GREEN : WHITE); laid.zones.push({ id: 'do-' + id, label: text, x: from - 3, y: Y - (m.hand === 'touch' ? 10 : 5), w: X - from + 6, h: m.hand === 'touch' ? 27 : 17, on, act }); X += 14;
    }
  }
}
/** Without the maker: his name stands in the facts and is searched. */
const short = (name: string) => name.replace(/^(Kodak|Fujifilm|Ilford|Polaroid|Canon|Agfa|Lomography) (?=\S)/, '');
const stockOf = (film: FilmId) => rigOf(film).stock, sampleOf = (c: Choice) => c.device && 'film' in c.device ? 'film ' + stockOf(c.device.film) : 'camera ' + c.row.name;
/** Which sorts of words are offered first. */
const ORDER = ['Kind', 'Picture', 'Where', 'Light', 'Format', 'Speed', 'Lens', 'Made for', 'Year', 'Mine'];
