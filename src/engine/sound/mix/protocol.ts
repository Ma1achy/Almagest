import { BAND_HZ } from '../room/faces';
import { SOUND_RECORDS } from '../../../makers/shared/sound/records/catalogue';
import { impedance } from '../../../makers/shared/sound/wave/medium';
import { SECOND, type Moment } from '../../../universe/time/clock';
import type { Decibels, Facing, OutputMode, Path, SoundKind, SoundScene } from '../room/faces';
import { DEFAULT_PINNA } from './head.hot';
import { makePackedScene, MAX_SOURCES, PATH_META_STRIDE, PATH_NUM_STRIDE, SOURCE_META_STRIDE, type PackedScene } from './mixer.hot';

const BANDS = BAND_HZ.length, GOLDEN = 0x9e3779b9;
export interface SplitMoment { secLo: number; secMid: number; secHi: number; fracS: number }
export function splitMoment(t: Moment): SplitMoment {
  const wholeS = t >> 32n;
  return { secLo: Number(BigInt.asUintN(32, wholeS)), secMid: Number(BigInt.asUintN(32, wholeS >> 32n)), secHi: Number(wholeS >> 64n), fracS: Number(t - wholeS * SECOND) / 2 ** 32 };
}

// source: Fowler, Noll and Vo FNV-1a 32-bit hash
export function hashString32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h | 0;
}

export class Rows {
  private readonly row = new Map<string, number>();
  private readonly free = Array.from({ length: MAX_SOURCES }, (_, i) => i);
  settle(addresses: readonly string[]): ReadonlyMap<string, number> {
    const wanted = new Set(addresses);
    for (const [address, row] of this.row) if (!wanted.has(address)) { this.row.delete(address); this.free.push(row); }
    for (const address of wanted) {
      const row = this.row.has(address) ? undefined : this.free.shift();
      if (row !== undefined) this.row.set(address, row);
    }
    return this.row;
  }
}

export interface MixControls {
  readonly muted?: ReadonlySet<string>;
  readonly solo?: string;
  readonly kindGains?: Partial<Record<SoundKind, number>>;
}
export const madeAtEar = (law: string): boolean => typeof SOUND_RECORDS.get(law)?.heardAtM === 'object';

function pathKeys(): (path: Path, id: number) => number {
  const seen = new Map<number, number>();
  return ({ order, way }, id) => {
    const base = Math.imul(id, 31) ^ (order << 4 | (way ? way.charCodeAt(0) + way.length : 0)), nth = seen.get(base) ?? 0;
    seen.set(base, nth + 1);
    return (base ^ Math.imul(nth, GOLDEN)) | 0;
  };
}

export interface Packed { readonly scene: PackedScene; readonly paths: readonly Path[] }
export function packSoundScene({ sources, paths = [], tail, ears, medium }: SoundScene, rows: Rows, { muted, solo, kindGains = {} }: MixControls = {}): Packed {
  const steps = tail?.energy.length ?? 0, scene = makePackedScene(paths.length, steps), rowOf = rows.settle(sources.map(s => s.address)), kept: Path[] = [];
  scene.soundMps = medium?.soundMps ?? 0;
  const { facing: { forward, up }, body: { headRadiusM, earDistanceM, earBackRad = 0, shoulder = 0, pinna = DEFAULT_PINNA } } = ears;
  scene.ears.set([...forward, ...up, headRadiusM, earDistanceM, earBackRad, shoulder, pinna.scale, pinna.depth, pinna.fold]);
  if (!medium) return { scene, paths: kept };

  const known = new Map(sources.map(s => [s.address, s])), first = new Map<string, number>(), nameWay = pathKeys();
  for (const source of sources) {
    const row = rowOf.get(source.address);
    if (row === undefined) continue;
    const audible = !muted?.has(source.address) && (solo === undefined || solo === source.address) && kindGains[source.kind] !== 0;
    scene.sourceMeta.set([hashString32(source.address), Number(audible)], row * SOURCE_META_STRIDE);
    for (let b = 0; b < BANDS; b++) scene.sourcePower[row * BANDS + b] = impedance(medium) * source.power[b]!;
  }
  for (const path of paths) if (path.delay < (first.get(path.from) ?? Infinity)) first.set(path.from, path.delay);
  for (const path of paths) {
    const source = known.get(path.from), row = rowOf.get(path.from);
    if (!source || row === undefined) continue;
    const atEar = madeAtEar(source.make.law), leads = path.delay === first.get(path.from);
    if (atEar && !leads) continue;
    const meta = kept.length * PATH_META_STRIDE, num = kept.length * PATH_NUM_STRIDE, loud = kindGains[source.kind] ?? 1;
    scene.pathMeta.set([row, nameWay(path, scene.sourceMeta[row * SOURCE_META_STRIDE]!), Number(leads && !atEar)], meta);
    scene.pathNumbers.set([atEar ? 0 : path.delay, atEar ? 1 : path.shift, path.distanceM ?? path.delay * medium.soundMps, ...path.direction], num);
    for (let b = 0; b < BANDS; b++) scene.pathNumbers[num + 6 + b] = loud * (atEar ? 1 : Math.sqrt(path.gain[b]!));
    kept.push(path);
  }
  scene.pathCount = kept.length;

  if (tail) {
    Object.assign(scene, { tailSteps: steps, tailStepS: tail.stepS, tailSizeM: tail.size, tailDirectionShare: tail.directionShare, tailHasDir: Number(tail.direction !== undefined) });
    [scene.tailDirX, scene.tailDirY, scene.tailDirZ] = tail.direction ?? [0, 0, -1];
    tail.energy.forEach((step, k) => { scene.tailEnergy.set(step, k * BANDS); });
  }
  return { scene, paths: kept };
}

export interface StripAt { readonly secLo: number; readonly secMid: number; readonly secHi: number; readonly part: number }
export interface Strip extends StripAt { readonly row: number; readonly owner: number; readonly samples: Float32Array<ArrayBuffer> }
export type WorkletCommand =
  | { readonly type: 'scene'; readonly scene: PackedScene; readonly clock: SplitMoment; readonly pace: number }
  | { readonly type: 'strip'; readonly strip: Strip }
  | { readonly type: 'ears'; readonly facing: Facing }
  | { readonly type: 'output'; readonly output: OutputMode }
  | { readonly type: 'exposure'; readonly referenceSplDb: Decibels; readonly held: boolean }
  | { readonly type: 'master'; readonly gain: number }
  | { readonly type: 'meter' };
export interface WorkletMeter { readonly splDb: Decibels; readonly leftSplDb: Decibels; readonly rightSplDb: Decibels; readonly referenceSplDb: Decibels; readonly activeVoices: number; readonly opsLastBlock: number; readonly sampleRate: number }
