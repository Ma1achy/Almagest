import { PC_PER_KM } from '../core/frames';
import { cube, projectView, segment, type LevelMark, type Point, type Stroke } from '../engine/level';
import { numberOf } from '../names/number';
import { Namer } from '../names/name';
import { USUAL_UNIVERSE } from '../names/universe';
import { YEAR_S } from '../universe/clock';
import { ageAt, C, zOfEta } from '../universe/cosmology';
import { spacing } from '../universe/field';
import { TILE, type Place, type Vec3 } from '../universe/interface';
import { formOf, GALAXY_FORMS, type GalaxyForm } from '../universe/listing';
import { between, keyOf, readEntries, spots, type Seen, type View } from '../universe/sky';
import { atLimit } from '../universe/units';
import type { CellReading, Survey } from '../universe/survey';
import type { Pictured } from './sky-picture';
import type { SkyWatch } from './sky-search';
import { addressOf, seenAt, type Universe } from './universe';

export interface LevelCounts {
  level: number; cells: number; haloes: number; galaxies: number; bytes: number; asked: number; made: number; late: number;
}
interface Cell extends CellReading { galaxies: number }
export interface CataloguePicture {
  levels: LevelCounts[];
  cells: { cell: Cell; lines: Stroke[]; label?: Point & { depthM: number } }[];
  galaxies: LevelMark[];
  links: Stroke[];
  field: (Point & { density: number })[];
  rings: { lines: Stroke[]; depthM: number; distanceLy: number; agoYears: number }[];
  reachMpc: number;
  magnitude: number;
  counts: Record<GalaxyForm, number>;
}

const tileKey = (level: number, cell: Vec3) => [level, ...cell].join('/');
export function catalogueCounts(parts: Survey[], galaxies: readonly Seen[]) {
  const cells = new Map<string, Cell>();
  for (const part of parts) for (const c of part.cells) {
    const key = tileKey(c.level, c.cell), old = cells.get(key);
    if (!old) cells.set(key, { ...c, galaxies: 0 });
    else {
      old.asked ||= c.asked;
      old.made ||= c.made;
      old.held ||= c.held;
      old.late &&= c.late;
      old.haloes = Math.max(old.haloes, c.haloes);
      old.bytes += c.bytes;
    }
  }
  const levels = new Map<number, LevelCounts>();
  function row(level: number) {
    if (!levels.has(level)) levels.set(level, { level, cells: 0, haloes: 0, galaxies: 0, bytes: 0, asked: 0, made: 0, late: 0 });
    return levels.get(level)!;
  }
  for (const g of galaxies) {
    const { level, cell } = addressOf(g.key);
    const tile = cells.get(tileKey(level, cell.map(x => Math.floor(x / TILE)) as Vec3));
    if (tile) tile.galaxies++;
    row(level).galaxies++;
  }
  for (const c of cells.values()) {
    const l = row(c.level);
    l.cells += Number(c.held);
    l.haloes += c.haloes;
    l.bytes += c.bytes;
    l.asked += Number(c.asked);
    l.made += Number(c.made);
    l.late += Number(c.late);
  }
  return { cells: [...cells.values()], levels: [...levels.values()].sort((a, b) => a.level - b.level) };
}

const metresPerMpc = 1e9 / PC_PER_KM;
// source: distance travelled by light in a Julian year
const lightYears = (mpc: number) => mpc * metresPerMpc / (C * 1000 * YEAR_S);

export function distanceRings(v: View, scaleMpc: number, etaMpc: number) {
  const pitch = 10 ** Math.floor(Math.log10(lightYears(scaleMpc)));
  const below = .12 * pitch / lightYears(1), now = ageAt(zOfEta(etaMpc));
  return [.5, 1, 2, 5].flatMap(k => {
    const distanceLy = k * pitch, distance = distanceLy / lightYears(1);
    if (distance >= etaMpc) return [];
    const radius = Math.sqrt(distance ** 2 - below ** 2);
    const points = Array.from({ length: 97 }, (_, i) => {
      const angle = Math.PI * (i / 96 - .5), forward = radius * Math.cos(angle);
      return [radius * Math.sin(angle), below * Math.cos(.2) - forward * Math.sin(.2), -forward * Math.cos(.2) - below * Math.sin(.2)];
    });
    const lines = points.slice(1).flatMap((b, i) => segment(v, points[i]!, b));
    return [{ lines, depthM: distance * metresPerMpc, distanceLy, agoYears: (now - ageAt(zOfEta(etaMpc - distance))) * 1e9 }];
  });
}

function viewAxes(v: View) {
  return [0, 3, 6].map(o => [0, 1, 2].map(i => v.axes.reduce((s, a, j) => s + a[i]! * v.rotation[o + j]!, 0)));
}

/** What the view reads of the universe. */
export interface Watched extends Pick<Universe, 'now'> { stage: { place: Place }; pictured?: Pictured; from: Place }
export class CatalogueView implements SkyWatch {
  private parts: Survey[] = [];
  /** Met by the search and too faint for it, by place from the zero of the store. */
  private faint?: Seen[];
  private readonly names: Namer;
  private readonly ranks = new Map<string, number>();
  constructor(readonly home: string, readonly magnitude?: number, seed = USUAL_UNIVERSE) {
    this.names = new Namer(null, seed);
  }
  survey = (parts: Survey[]) => {
    this.parts = parts;
    this.faint = undefined;
    this.ranks.clear();
    for (const p of parts) for (const [host, rank] of p.ranks) this.ranks.set(host, rank);
  };
  reset() { this.survey([]); }
  get ready() { return !!this.parts.length; }
  read(u: Watched): CataloguePicture {
    if (!u.pictured) throw Error('Draw the catalogue sky before reading it');
    const { view: v, list, full, points, profiles, rows, magnitudeR, knownMagnitude } = u.pictured, { from } = u, axes = viewAxes(v);
    const zero = between(from, { cell: [0, 0, 0], offset: [0, 0, 0] });
    const relative = (at: readonly number[]) => axes.map(a => a.reduce((s, x, i) => s + x * (at[i]! - v.eye[i]!), 0));
    const world = (at: readonly number[]) => relative(at.map((x, i) => x + zero[i]!));
    const forms = new Map<string, { form: GalaxyForm; left: boolean }>();
    list.forEach(({ key }, i) => {
      const form = formOf(full.has(key), points[i] ?? 0, profiles.get(key) ?? 0);
      forms.set(key, { form, left: form === 'even' && atLimit(magnitudeR[i]!, knownMagnitude) > 0 });
    });
    this.faint ??= this.parts.flatMap(p => readEntries(p.faint, from, p.faint.count));
    const extra = this.faint.filter(g => !forms.has(g.key));
    const all = [...list, ...extra.map(g => seenAt(g, u.now.a))];
    const counted = catalogueCounts(this.parts, all);
    const cells = counted.cells.map(cell => {
      const edge = TILE * spacing(cell.level), low = cell.cell.map(x => x * edge);
      const lines = cube(v, low, edge, world);
      const centre = world(low.map(x => x + .5 * edge)), label = projectView(v, centre);
      return { cell, lines, label: label ? { ...label, depthM: Math.hypot(...centre) * metresPerMpc * u.now.a } : undefined };
    });
    const field: CataloguePicture['field'] = [];
    for (const part of this.parts) for (let i = 0; i < part.field.length; i += 4) {
      const p = projectView(v, world([part.field[i]!, part.field[i + 1]!, part.field[i + 2]!]));
      if (p && p.x >= 0 && p.y >= 0 && p.x < v.width && p.y < v.height) field.push({ ...p, density: part.field[i + 3]! });
    }
    const visible = spots(v, all, undefined, new Set([...forms].filter(([, f]) => f.form !== 'even').map(([key]) => key)));
    const named = new Set([...visible].sort((a, b) => b.flux * b.seen.fade - a.flux * a.seen.fade).slice(0, 8));
    for (const s of [...visible].sort((a, b) => a.distance - b.distance).slice(0, 8)) named.add(s);
    const at = new Map(all.map(g => [g.key, g.at]));
    const counts = { even: 0, point: 0, profile: 0, full: 0 }, links: Stroke[] = [];
    const galaxies = visible.map(s => {
      const key = s.seen.key, home = key === this.home, galaxy = addressOf(key);
      const { form, left } = forms.get(key) ?? { form: 'even' as const, left: false }, drawnRows = rows.get(key) ?? 0;
      counts[form]++;
      if (galaxy.path.length > 1) {
        const host = at.get(keyOf({ ...galaxy, path: galaxy.path.slice(0, -1) }));
        if (host) links.push(...segment(v, relative(s.seen.at), relative(host)));
      }
      let label: string | undefined;
      if (home || named.has(s)) {
        const host = keyOf({ ...galaxy, path: galaxy.path.slice(0, 1) }), rank = this.ranks.get(host);
        const word = rank === undefined ? null : this.names.wordsAtRank(galaxy, rank).words[0];
        label = home ? word ? 'Home  ' + word : 'Home' : word ?? numberOf({ galaxy }) ?? undefined;
      }
      const depthM = s.distance * metresPerMpc * u.now.a;
      return { x: s.x, y: s.y, radiusPx: s.size, depthM, home, label,
        answer: { what: key, level: GALAXY_FORMS.indexOf(form), levels: GALAXY_FORMS.length, form,
          why: left ? 'budget' : 'size', errorPx: form === 'point' ? s.size : null,
          samples: drawnRows, bytes: form === 'full' ? null : drawnRows * 16 * Float32Array.BYTES_PER_ELEMENT } } satisfies LevelMark;
    });
    const distance = (at: Vec3) => Math.hypot(...relative(at));
    const scaleMpc = distance(between(from, u.stage.place));
    const reachMpc = list.reduce((far, g) => Math.max(far, distance(g.at)), 0);
    const rings = scaleMpc > 0 ? distanceRings(v, scaleMpc, u.now.eta) : [];
    return { cells, field, links, levels: counted.levels, galaxies, rings, counts, reachMpc, magnitude: knownMagnitude };
  }
}
