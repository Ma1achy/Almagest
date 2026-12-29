import type { Vec3 } from '../../core/frames';
import { groundColour, levelColour } from '../../engine/flat-cells';
import type { FlatScene } from '../../engine/flat-scene';
import { grid } from '../../engine/flat-sphere';
import { BIOMES, LIFE_LEVELS } from '../../kinds/planet/land/surface-fields';
import { groundFields } from '../../search/field-ground';
import { planetFields } from '../../search/field-planet';
import { SIDE, type Patch } from './ground';

interface Tile { frame: number; points: Vec3[]; level: number; page: Patch; squares: Float64Array }
const index = (x: number, y: number) => y * (SIDE + 1) + x;

type ScalarKey =
  | 'heightM' | 'slope' | 'warmthK' | 'rainMYear' | 'craterAge'
  | 'plateSpeedMmYr' | 'floorAgeMyr' | 'volcanicHeatWm2'
  | 'waterDepthM' | 'riverFlowM3S' | 'ice' | 'soil'
  | 'bands' | 'windMS' | 'cloudHeightKm';

type CategoryKey = 'plate' | 'biome' | 'life';

export interface WorldFieldSpec {
  view: string;
  fieldId: string;
  name: string;
  unit: string;
  kind: 'scalar' | 'category' | 'matter';
  key?: ScalarKey | CategoryKey;
  categories?: readonly string[];
  vector?: 'plateVelMmYr' | 'windVecMS';
  digits?: number;
}

const registered = new Map([...planetFields, ...groundFields].map(f => [f.id, f]));
const reg = (view: string, fieldId: string, spec: Omit<WorldFieldSpec, 'view' | 'fieldId' | 'name' | 'unit'>): WorldFieldSpec => {
  const f = registered.get(fieldId);
  if (!f) throw new RangeError('Choose a registered planet or ground field instead of ' + fieldId);
  return { view, fieldId, name: f.name, unit: f.unit, ...spec };
};

export const WORLD_FIELDS: readonly WorldFieldSpec[] = [
  reg('height', 'ground.height', { kind: 'scalar', key: 'heightM', digits: 0 }),
  reg('slope', 'ground.slope', { kind: 'scalar', key: 'slope', digits: 3 }),
  reg('warmth', 'ground.surfaceWarmth', { kind: 'scalar', key: 'warmthK', digits: 4 }),
  reg('rain', 'planet.rain', { kind: 'scalar', key: 'rainMYear', digits: 4 }),
  { view: 'matter', fieldId: 'ground.matter0', name: 'Surface matter', unit: 'share', kind: 'matter' },
  reg('craterAge', 'ground.exposure', { kind: 'scalar', key: 'craterAge', digits: 3 }),
  reg('plates', 'planet.plate', { kind: 'category', key: 'plate', vector: 'plateVelMmYr' }),
  reg('plateMotion', 'planet.plates', { kind: 'scalar', key: 'plateSpeedMmYr', vector: 'plateVelMmYr', digits: 3 }),
  reg('floorAge', 'planet.age', { kind: 'scalar', key: 'floorAgeMyr', digits: 3 }),
  reg('volcanicHeat', 'ground.volcanicHeat', { kind: 'scalar', key: 'volcanicHeatWm2', digits: 3 }),
  reg('waterDepth', 'ground.water', { kind: 'scalar', key: 'waterDepthM', digits: 3 }),
  reg('riverFlow', 'ground.riverFlow', { kind: 'scalar', key: 'riverFlowM3S', digits: 3 }),
  reg('ice', 'ground.ice', { kind: 'scalar', key: 'ice', digits: 3 }),
  reg('soil', 'ground.loose', { kind: 'scalar', key: 'soil', digits: 3 }),
  reg('biome', 'ground.biome', { kind: 'category', key: 'biome', categories: BIOMES }),
  reg('life', 'ground.life', { kind: 'category', key: 'life', categories: LIFE_LEVELS }),
  reg('bands', 'planet.bands', { kind: 'scalar', key: 'bands', digits: 3 }),
  reg('wind', 'planet.gasWind', { kind: 'scalar', key: 'windMS', vector: 'windVecMS', digits: 3 }),
  reg('gasWarmth', 'planet.gasWarmth', { kind: 'scalar', key: 'warmthK', digits: 4 }),
  reg('cloudHeight', 'planet.cloudHeight', { kind: 'scalar', key: 'cloudHeightKm', digits: 3 }),
];

const byView = new Map(WORLD_FIELDS.map(f => [f.view, f]));
const byFieldId = new Map(WORLD_FIELDS.map(f => [f.fieldId, f]));

export function worldFieldOf(viewOrId: string): WorldFieldSpec | undefined {
  return byView.get(viewOrId) ?? byFieldId.get(viewOrId);
}

function hasFiniteValues(values: ArrayLike<number> | undefined): boolean {
  if (!values || !values.length) return false;
  for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i]!)) return true;
  return false;
}

/** Only fields that have values on this world's patch(es) are offered. */
export function availableFields(patches: Patch | readonly Patch[]): WorldFieldSpec[] {
  const list = Array.isArray(patches) ? patches : [patches];
  if (!list.length) return [];
  const isGas = list.some(p => p.bands !== undefined);
  return WORLD_FIELDS.filter(spec => {
    if (isGas) {
      if (spec.view === 'warmth') return false;
      if (spec.view === 'height') return false;
      if (spec.view === 'matter') return false;
    } else if (spec.view === 'gasWarmth') {
      return false;
    }
    if (spec.kind === 'matter') return list.some(p => p.names.length > 0 && p.shares.length > 0);
    if (!spec.key) return false;
    return list.some(p => hasFiniteValues(p[spec.key!]));
  });
}

/** The least and the most of a field in the picture, but for the outer fiftieth of its area: a level that comes in moves neither. */
export function seenRange(tiles: readonly { squares: ArrayLike<number>; values: ArrayLike<number> }[]): [low: number, high: number] | undefined {
  const all: [value: number, areaPx: number][] = [];
  let total = 0;
  for (const { squares, values } of tiles) for (let i = 0; i < squares.length; i++) {
    const areaPx = squares[i]!;
    const v = values[index(i % SIDE, Math.floor(i / SIDE))]!;
    if (!(areaPx > 0) || !Number.isFinite(v)) continue;
    all.push([v, areaPx]); total += areaPx;
  }
  if (!all.length) {
    let low = Infinity, high = -Infinity;
    for (const { values } of tiles) for (let i = 0; i < values.length; i++) {
      const v = values[i]!;
      if (!Number.isFinite(v)) continue;
      if (v < low) low = v;
      if (v > high) high = v;
    }
    return low <= high ? [low, high] : undefined;
  }
  all.sort((a, b) => a[0] - b[0]);
  const at = (share: number) => { let sum = 0; for (const [value, areaPx] of all) if ((sum += areaPx) >= share * total) return value; return all.at(-1)![0]; };
  return [at(.02), at(.98)];
}

function outline(out: FlatScene, { frame, points }: Tile) {
  for (let i = 0; i < SIDE; i++) for (const edge of [0, SIDE]) {
    out.line(frame, points[index(edge, i)]!, points[index(edge, i + 1)]!, 0xff392718);
    out.line(frame, points[index(i, edge)]!, points[index(i + 1, edge)]!, 0xff392718);
  }
}

function motionTicks(out: FlatScene, { frame, points, page }: Tile, key: 'plateVelMmYr' | 'windVecMS') {
  const vec = page[key];
  if (!vec) return;
  let maxMag = 0;
  for (let i = 0; i < points.length; i++) {
    maxMag = Math.max(maxMag, Math.hypot(vec[3 * i]!, vec[3 * i + 1]!, vec[3 * i + 2]!));
  }
  if (!(maxMag > 1e-6)) return;
  const edgeLen = Math.hypot(
    points[1]![0] - points[0]![0],
    points[1]![1] - points[0]![1],
    points[1]![2] - points[0]![2],
  );
  const scale = 0.45 * edgeLen / maxMag;
  const step = Math.max(1, Math.floor(SIDE / 2));
  for (let y = 0; y <= SIDE; y += step) for (let x = 0; x <= SIDE; x += step) {
    const i = index(x, y), p = points[i]!;
    const vx = vec[3 * i]!, vy = vec[3 * i + 1]!, vz = vec[3 * i + 2]!;
    if (!(Math.hypot(vx, vy, vz) > 1e-6)) continue;
    const q: Vec3 = [p[0] + vx * scale, p[1] + vy * scale, p[2] + vz * scale];
    out.line(frame, p, q, 0xfff7f3eb);
  }
}

function mixture({ names, shares }: Patch, at: number) {
  const rgb = [0, 0, 0];
  for (let i = 0; i < names.length; i++) {
    const share = shares[at * names.length + i]!, ink = levelColour(i, 0, Math.max(1, names.length - 1));
    for (let c = 0; c < 3; c++) rgb[c]! += share * (ink >> (8 * c) & 255);
  }
  return (0xff000000 | Math.round(rgb[0]!) | Math.round(rgb[1]!) << 8 | Math.round(rgb[2]!) << 16) >>> 0;
}

const missingInk = 0xff282420;
const formatNum = (v: number, digits = 3) => digits === 0 ? v.toFixed(0) : Number(v.toPrecision(digits)).toString();

export class FlatFields {
  readonly levels: Record<number, number> = {};
  readonly key: { label: string; colour: number }[] = [];
  private tiles: Tile[] = [];

  add(frame: number, points: Vec3[], level: number, page: Patch, squares: Float64Array) {
    this.tiles.push({ frame, points, level, page, squares });
    this.levels[level] = (this.levels[level] ?? 0) + 1;
  }

  available(): WorldFieldSpec[] {
    return availableFields(this.tiles.map(t => t.page));
  }

  draw(out: FlatScene, view: string) {
    if (!this.tiles.length) return;
    const isGas = this.tiles[0]!.page.bands !== undefined;
    const spec = worldFieldOf(view === 'warmth' && isGas ? 'gasWarmth' : view);
    const depth = this.tiles[0]!.page.depthBar;
    if (spec && depth !== undefined) {
      this.key.push({ label: `Depth   ${formatNum(depth, 3)} bar`, colour: 0xff80dfff });
    }

    if (spec?.kind === 'scalar' && spec.key) {
      const k = spec.key as ScalarKey;
      const range = seenRange(this.tiles.flatMap(({ page, squares }) => {
        const vals = page[k];
        return vals ? [{ squares, values: vals }] : [];
      }));
      if (range) {
        const [low, high] = range;
        const unit = spec.unit ? ' ' + spec.unit : '';
        this.key.push({ label: spec.name, colour: 0xfff7f3eb });
        for (const [name, value] of [['Low     ', low], ['High    ', high]] as const) {
          this.key.push({
            label: name + formatNum(value, spec.digits) + unit,
            colour: levelColour(value, low, high),
          });
        }
        for (const tile of this.tiles) {
          const { page, frame, points } = tile;
          const values = page[k];
          grid(out, frame, points, SIDE, values ? at => {
            const v = values[at]!;
            return Number.isFinite(v) ? levelColour(Math.max(low, Math.min(high, v)), low, high) : missingInk;
          } : groundColour(tile.level));
          outline(out, tile);
          if (spec.vector) motionTicks(out, tile, spec.vector);
        }
        return;
      }
    } else if (spec?.kind === 'category' && spec.key) {
      const k = spec.key as CategoryKey;
      const present = new Set<number>();
      let maxId = 0;
      for (const { page } of this.tiles) {
        const vals = page[k];
        if (!vals) continue;
        if (k === 'plate' && page.plateCount) maxId = Math.max(maxId, page.plateCount - 1);
        for (let i = 0; i < vals.length; i++) {
          const v = vals[i]!;
          present.add(v);
          if (v > maxId) maxId = v;
        }
      }
      if (present.size > 0) {
        const names = spec.categories;
        const top = Math.max(1, names ? names.length - 1 : maxId);
        this.key.push({ label: spec.name + (spec.unit ? ' (' + spec.unit + ')' : ''), colour: 0xfff7f3eb });
        for (const id of [...present].sort((a, b) => a - b).slice(0, 12)) {
          this.key.push({
            label: names ? names[id] ?? String(id) : `Plate ${id}`,
            colour: levelColour(id, 0, top),
          });
        }
        for (const tile of this.tiles) {
          const { page, frame, points } = tile;
          const values = page[k];
          grid(out, frame, points, SIDE, values ? at => levelColour(values[at]!, 0, top) : groundColour(tile.level));
          outline(out, tile);
          if (spec.vector) motionTicks(out, tile, spec.vector);
        }
        return;
      }
    } else if (spec?.kind === 'matter') {
      const { names } = this.tiles[0]!.page;
      if (names.length) {
        names.forEach((label, i) => this.key.push({ label, colour: levelColour(i, 0, Math.max(1, names.length - 1)) }));
        for (const tile of this.tiles) {
          grid(out, tile.frame, tile.points, SIDE, at => mixture(tile.page, at));
          outline(out, tile);
        }
        return;
      }
    }

    for (const tile of this.tiles) {
      grid(out, tile.frame, tile.points, SIDE, groundColour(tile.level));
      outline(out, tile);
    }
  }
}
