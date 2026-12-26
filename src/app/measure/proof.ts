import { LEAVE } from '../../core/frames';
import { SKIN } from '../../engine/solid/space';
import { WIDE } from '../../engine/solid/visitor';
import { SECOND, YEAR_S } from '../../universe/clock';
import type { PlaceId } from '../bench/places';

export const MILLENNIUM = BigInt(1000 * YEAR_S) * SECOND;
// source: HI 21 cm, 10 micron thermal IR, V, far UV, 1 nm soft X-ray.
export const BANDS_UM = [210000, 10, .55, .15, .001] as const;
export const BANDS = ['Radio', 'Infrared', 'Visible', 'Ultraviolet', 'X-ray'] as const;

export interface Readings {
  frames: { path: string[]; radiusShare: number; maxOffsetM: number; nearM: number; errorMm: number };
  detail: { levels: number[]; held: number; limit: number; deepest: number; texelPx: number; targetPx: number;
    late: number; bricks: number; brickLevel: number; overflow: number; stars: number; starLevels: number };
  field: { address: string; recordBytes: number; changed: number; backCos: number; skies: { octants: number[]; expected: number; separationMpc: number; radiusMpc: number }[] };
  clock: { elapsed: bigint; returned: bigint; bodies: number; movedM: number; changed: number; orbits: number; residual: number };
  spectrum: { wavelengthsUm: number[]; temperatureK: number; sumWm2: number; lawWm2: number };
  light: { source: string; samples: { kind: string; distanceM: number; flux: number; expected: number }[]; missing?: string };
  lens: { holeRad: number; holeLawRad: number; gridRad: number; gridLawRad: number };
  hosts: { kind: string; host: string; draws: number; bytes: number }[];
  feet: { stood: boolean; driftM: number; walkedM: number; pages: number; crossed: boolean; wallGapM: number; pushM: number };
  cost: { liveBytes: number; draws: number; passes: string[]; still: string[]; timesMs: Record<string, number>; canTime: boolean };
}

export type ProofId = keyof Readings;
export type ProofEngine = { [K in ProofId]: () => Promise<Readings[K]> };
export type Result = { id: string; name: string; status: 'pass' | 'fail' | 'missing' | 'cannot judge' | 'not in yet'; measured: string };
export type TourResult = Result & { sources: string[] };
export class Unverified extends Error {}
export type Unavailable = { unavailable: string };
export class Missing extends Error {}
export interface Entry<K extends ProofId = ProofId> {
  id: K;
  name: string;
  view: PlaceId | 'grid' | Unavailable;
  debug: string;
  check(engine: Pick<ProofEngine, K>): Promise<Result>;
}

const number = (value: number) => Number(value.toPrecision(5));
const count = (n: number) => Number.isSafeInteger(n) && n > 0;
const relative = (a: number, b: number) => Math.abs(a / b - 1);
const flux = (x: number, expected: number, tolerance: number) => x > 0 && expected > 0 && relative(x, expected) <= tolerance;
const measured = (ok: boolean, text: string, missing?: string) => ({ ok, text, missing });
function entry<K extends ProofId, V extends Entry['view']>(id: K, name: string, view: V, debug: string,
  judge: (reading: Readings[K]) => ReturnType<typeof measured>): Entry<K> & { view: V } {
  return { id, name, view, debug, async check(engine) {
    try {
      const reading = await engine[id]();
      if (reading == null) throw new Missing(debug);
      const numbers: number[] = [];
      JSON.stringify(reading, (_, x) => {
        if (typeof x === 'number') {
          if (!Number.isFinite(x)) throw Error('Invalid reading ' + _ + ' = ' + x);
          numbers.push(x);
        }
        return typeof x === 'bigint' ? String(x) : x;
      });
      if (!numbers.length) throw new Missing('No numbers for ' + debug);
      const { ok, text, missing } = judge(reading);
      return { id, name, status: !ok ? 'fail' : missing ? 'missing' : 'pass', measured: missing ? text + '. ' + missing : text };
    } catch (error) {
      if (error instanceof Unverified) throw error;
      return { id, name, status: error instanceof Missing ? 'missing' : 'fail', measured: error instanceof Error ? error.message : String(error) };
    }
  } };
}

export const PROOFS = [
  entry('frames', 'One frame', 'plants', 'Nested frames', r => {
    const path = r.path.join(' > ');
    return measured(path.startsWith('universe > galaxy > system > body') && r.radiusShare > 0 && r.radiusShare <= LEAVE &&
      r.maxOffsetM >= r.nearM && r.nearM > 0 && r.errorMm >= 0 && r.errorMm <= SKIN * 1000,
    `${path}, ${number(r.radiusShare)} of radius, largest body distance on GPU ${number(r.maxOffsetM)} m, at ${number(r.nearM)} m error ${number(r.errorMm)} mm`);
  }),
  entry('detail', 'Detail by size', 'ground', 'Level of detail', r => {
    const levels = r.levels.flatMap((n, i) => n ? [i + '=' + n] : []);
    // source: land/ask.ts, the coarser of the two blended levels covers at most twice the selected width.
    return measured(count(r.held) && r.held <= r.limit && count(r.deepest) && r.levels[r.deepest]! > 0 &&
      r.levels.every((n, i) => n === 0 || count(n) && i <= r.deepest) && r.levels.reduce((a, n) => a + n, 0) === r.held &&
      r.texelPx > 0 && r.texelPx <= 2 * r.targetPx && r.late === 0 && count(r.bricks) && r.brickLevel >= 0 && r.overflow === 0 &&
      count(r.stars) && count(r.starLevels), `${r.held}/${r.limit} patches by level ${levels.join(' ')}, deepest ${r.deepest}, largest sampled texel ${number(r.texelPx)} px (target ${number(r.targetPx)}), ${r.late} late, ${r.bricks} bricks to L${r.brickLevel}, ${r.overflow} overflow, ${r.stars} stars in ${r.starLevels} levels`);
  }),
  entry('field', 'Endless sky', 'galaxy', 'Look back', r => {
    const skies = r.skies.map(s => ({ ...s, total: s.octants.reduce((a, n) => a + n, 0) }));
    return measured(!!r.address && count(r.recordBytes) && r.changed === 0 && Math.abs(1 - r.backCos) < 1e-6 &&
      skies.length === 3 && skies.every(s => s.radiusMpc > 0 && s.separationMpc > 2 * s.radiusMpc &&
        s.octants.length === 8 && s.octants.every(count) && s.expected > 0 &&
        Math.abs(s.total - s.expected) <= 3 * Math.sqrt(s.expected)),
    `${r.address}, ${r.changed}/${r.recordBytes} bytes differ, back cosine ${number(r.backCos)}, halo neighbours/mean (within 3 standard deviations) ${skies.map(s => s.total + '/' + number(s.expected) + ' (' + s.octants.filter(count).length + '/8 directions)').join(', ')}`);
  }),
  entry('clock', 'One clock', 'system', 'Kepler orbits', r =>
    measured(r.elapsed === MILLENNIUM && r.returned === 0n && count(r.bodies) && r.movedM > 0 && r.changed === 0 &&
      count(r.orbits) && r.residual >= 0 && r.residual <= 1e-6,
    `${Number(r.elapsed) / Number(SECOND) / YEAR_S} years, back ${r.returned} ticks off, ${r.changed} changed values in ${r.bodies} bodies, moved ${number(r.movedM)} m, ${r.orbits} orbits, worst residual ${number(r.residual)}`)),
  entry('spectrum', 'One spectrum', 'system', 'Five bands', r =>
    measured(r.wavelengthsUm.length === BANDS_UM.length && BANDS_UM.every((um, i) => relative(r.wavelengthsUm[i]!, um) < 1e-6) &&
      r.temperatureK > 0 && flux(r.sumWm2, r.lawWm2, 1e-6),
    `${r.wavelengthsUm.map((um, i) => BANDS[i] + ' ' + number(um)).join(', ')} um, ${number(r.temperatureK)} K, sum ${number(r.sumWm2)} vs ${number(r.lawWm2)} W/m²`)),
  entry('light', 'One light', 'planet', 'Starlight', r =>
    measured(!!r.source && r.samples.length === 3 && ['surface', 'volume', 'point'].every((kind, i) => {
      const s = r.samples[i]!;
      return s.kind === kind && s.distanceM > 0 && flux(s.flux, s.expected, 1e-6);
    }), `Light law at star ${r.source}, measured/expected nMgy ${r.samples.map(s => s.kind + ' at ' + number(s.distanceM) + ' m ' + number(s.flux) + '/' + number(s.expected)).join(', ')}`, r.missing)),
  entry('lens', 'Lensing', 'grid', 'Debug view · Bent grid', r =>
    measured(flux(r.holeRad, r.holeLawRad, 1e-3) && flux(r.gridRad, r.gridLawRad, 1e-3),
    `Debug view · Measured/expected radians, grid ${number(r.gridRad)}/${number(r.gridLawRad)}, Schwarzschild ray ${number(r.holeRad)}/${number(r.holeLawRad)}`)),
  entry('hosts', 'Hosts', 'plants', 'Draws and storage', r =>
    measured(r.length === 3 && ['surface', 'volume', 'points'].every(host =>
      r.some(h => h.host === host && !!h.kind && count(h.draws) && count(h.bytes))),
    r.map(h => `${h.host} (${h.kind}) ${h.draws} ${h.host === 'volume' ? 'dispatches' : 'draws'}, ${h.bytes} bytes`).join(', '))),
  entry('feet', 'Feet', { unavailable: 'The contact test places a cottage by hand across a ground seam.' }, 'Ground contact', r =>
    measured(r.stood && r.driftM >= 0 && r.driftM <= SKIN && r.walkedM > WIDE && r.pages === 2 && r.crossed &&
      Math.abs(r.wallGapM - WIDE) <= 2 * SKIN && r.pushM >= 0 && r.pushM <= SKIN,
    `${r.stood ? 'standing' : 'unsupported'}, drift ${number(r.driftM)} m, walked ${number(r.walkedM)} m, ${r.pages} patches, seam ${r.crossed ? 'crossed' : 'missed'}, wall gap ${number(r.wallGapM)} m, pushed ${number(r.pushM)} m`)),
  entry('cost', 'Frame cost', 'galaxy', 'Pass timings', r => {
    const left = [...new Set(r.passes.filter(p => !r.still.includes(p)))];
    const times = Object.entries(r.timesMs);
    return measured(count(r.liveBytes) && count(r.draws) && left.length > 0 && r.still.length < r.passes.length && r.passes.every(p => p.length > 0) &&
      (!r.canTime || times.length > 0) && times.every(([, ms]) => ms >= 0),
    `${r.liveBytes} bytes, ${r.draws} draws, ${r.canTime ? 'ms ' + times.map(([p, t]) => p + ' ' + number(t)).join(', ') : 'no device clock'}, still skips ${left.join(', ') || 'nothing'}`);
  }),
] as const;

export function proofTable(rows: readonly (Result & { sources?: string[] })[]) {
  const clean = (value: string) => value.replace(/\s+/g, ' ');
  return ['Check\tResult\tSources\tMeasured', ...rows.map(r =>
    [r.name, r.status, r.sources?.join(' · ') ?? '', r.measured].map(clean).join('\t'))].join('\n');
}
