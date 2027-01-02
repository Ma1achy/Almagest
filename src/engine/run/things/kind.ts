import type { GivesWay } from '../level/gives-way';
import type { UnitInterval } from '../../../core/units';
import { broken } from '../../../core/result';
import type { Item, Made, MadeParts } from '../../../makers/shared/records/things';
import type { Lamp } from '../../../core/physics/light/emission/lamp';
import type { Mist } from '../../../makers/shared/records/air/mist';
import type { Fume } from '../../../makers/shared/records/air/fume';
import type { Land } from '../../../makers/land/planet-sites/land/ground/relief';
import type { FrameKind } from '../../../core/physics/frames/coordinates';
import type { WorldSites } from '../worlds/sites';
import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Moment } from '../../../universe/time/clock';
import type { ChangeOf, FieldId, Fields, OwnerOf } from '../fields/index';
import type { PlaceTerrain } from '../fields/terrain';
import type { Job } from '../jobs/queue';
import type { Growing } from './skeleton';
import type { Joints } from './joints';
import type { MaterialRow } from '../../../core/physics/matter/types';
import type { Solid } from './solid';
import type { BlockValues, RowSpec } from './row-spec';
import { type Build } from '../jobs/build.gpu';

export interface Cell { frame: string; level: number; at: readonly [number, number, number];   layer?: number }
export const cellKey = (c: Cell): string => `${c.frame}|${c.level}|${c.at.join()}|${c.layer ?? 0}`;

export interface PlaceContext<S = unknown> {
  whole?: boolean;
  forContact?: true;
  seed: number;
  settings: S;
  body?: { id: string; radiusM: number; gravity: number; land?: Land; terrain?: PlaceTerrain; air?: boolean };
  fields: Fields;
  chance(n: number, question: number): UnitInterval;
  chanceIn(cell: Cell): (n: number, question: number) => UnitInterval;
}

export interface Setting { default: number | boolean | string; range?: readonly [number, number]; choices?: readonly string[]; unit?: string; help: string }
export type SettingsSpec = Readonly<Record<string, Setting>>;
type SettingValue<V> = V extends boolean ? boolean : V extends number ? number : string;
export type SettingsOf<T extends SettingsSpec> = { [K in keyof T]: SettingValue<T[K]['default']> };

export interface Tally { count: number; what: string; tallM: number }
export interface Share<T> { share(): readonly T[] }
export interface PointForm {
  halfM: readonly [number, number, number];
  at?: readonly [xM: number, yM: number, zM: number];
  material: MaterialRow;
  filled?: number;
  lamp?: readonly [kelvin: number, share: number];
}

export interface LevelMesh {
  omitted?: string;
  measuresWhole?: true;
  corners?: number;
  needs?: { job?: string; build?: string };
  // source: OURS, what a mesh is reckoned for before it is made, or a kind whose meshes are dear would seem to cost nothing and what stands beside it would be given their room
  triangles?(r: object): number | undefined;
}
export interface Level<R> extends LevelMesh {
  error(r: R): { lengthM: number; light: number };
  bytes(r: R): number;
  more?: readonly LevelMesh[];
  whole?: true;
  stands?: true;
}

// source: OURS, `covers`: the levels below this one cover only a share of their place (crowds/cover.wgsl), and only they pay for asking the pattern
export interface GpuPart { wgsl: string; covers?: number; sky?: true; panes?: true; gloss?: true; veil?: string }

export interface Kind<S extends RowSpec = RowSpec, R extends object = object, P extends object = object, T extends SettingsSpec = SettingsSpec> {
  id: string;
  under: readonly FrameKind[];
  settings?: T;
  with?: string;
  wanted?(scene: WorldSites): Partial<SettingsOf<T>> | null;
  refine?(item: Item<R, P>, parts: MadeParts): Item<R, P>;
  alone?: true;
  scene?(record: R): string | undefined;
  imagined?: true;

  place?: {
    layers: readonly { cellM: number; reachM: number; fromM?: number; goneM?: number; givesWay?: GivesWay; applies?(land?: Land): boolean; carried?: true; local?: 'relief' | 'climate'; early?(body: NonNullable<PlaceContext['body']>, cell: Cell): boolean }[];
    items(ctx: PlaceContext<SettingsOf<T>>, cell: Cell): Iterable<Item<R, P>>;
    steps?(ctx: PlaceContext<SettingsOf<T>>, cell: Cell): Iterable<Item<R, P> | Share<Item<R, P>> | undefined>;
    counts?(item: Item<R, P>): number;
    tally?(ctx: PlaceContext<SettingsOf<T>>, cell: Cell): Generator<undefined, Tally | null> };
  reachM(item: Item<R, P>): number;
  grows?: Growing<R, P>;
  heightM?(r: R, piece?: P): number;
  rangeM?(r: R): readonly [from: number, until: number];
  point?(r: R): PointForm;
  mean?(r: R): PointForm;
  mist?(r: R): readonly Mist[];
  fume?(r: R): readonly Fume[];
  lamps?(r: R): readonly Lamp[];
  solid?: Solid<R, P>;
  matter?: readonly string[];
  levels: readonly Level<R>[];
  detailScale?(record: R): number;
  distributed?: true;
  room?(data: R): string;
  previewLevel?(data: R): number | undefined;

  row: S;
  fixed(r: R): BlockValues<S, 'fixed'>;
  time?(r: R, t: Moment): BlockValues<S, 'time'>;
  band?(r: R, bands: Bands): BlockValues<S, 'band'>;
  joints?: Joints<R, Moment>;
  piece?: { row: RowSpec; values(p: P): Record<string, unknown> };

  jobs?: Readonly<Record<string, Job<object, Made> & {   of?(r: R): object }>>;
  builds?: Readonly<Record<string, Build<R>>>;
  fields?: { reads?: readonly FieldId[]; owns?: readonly OwnerOf[]; changes?: readonly ChangeOf[] };
  gpu?: GpuPart;
}

export type DrawnKind<S extends RowSpec = RowSpec, R extends object = object, P extends object = object, T extends SettingsSpec = SettingsSpec> = Kind<S, R, P, T> & { gpu: GpuPart };

export type AnyKind = Kind<RowSpec, object, any, SettingsSpec>;
export type AnyDrawnKind = AnyKind & { gpu: GpuPart };
export function* unrested<T extends object>(steps: Iterable<T | Share<T> | undefined>): Iterable<T> { for (const x of steps) if (x && !('share' in x)) yield x; }

const refuse = (id: string, why: string): never => { broken(`Kind '${id}': ${why}`); };
export function worldKind<S extends RowSpec, R extends object, P extends object = never, T extends SettingsSpec = Record<never, never>>(k: Kind<S, R, P, T>): Kind<S, R, P, T> {
  const wrong = (why: string) => refuse(k.id, why);
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(k.id)) wrong('an id has small letters and figures, joined by -');
  const first = k.levels[0] ?? wrong('it has no level');
  if (first.needs || first.more?.some(m => m.needs)) wrong('level 0 may need nothing: it is what is drawn while everything else is being made');
  k.levels.forEach((l, i) => {
    if ((l.more?.length ?? 0) !== (first.more?.length ?? 0)) wrong(`level ${i} has ${1 + (l.more?.length
      ?? 0)} meshes and level 0 has ${1 + (first.more?.length ?? 0)}: a mesh without a part in a level has corners 0`);
    if (l.whole && i && !k.levels[i - 1]!.whole) wrong(`level ${i} stands for the whole thing and level ${i - 1} does not`);
  });
  k.levels.forEach((level, i) => [level, ...level.more ?? []].forEach((l, _, all) => {
    if (all.every(m => !m.needs?.job && !m.corners) || (l.corners ?? 0) % 3) wrong(`level ${i} has neither a job nor corners, three to a triangle`);
    if (l.needs?.job && !k.jobs?.[l.needs.job]) wrong(`level ${i} needs the job '${l.needs.job}', which it does not have`);
    if (l.needs?.build && !k.builds?.[l.needs.build]) wrong(`level ${i} needs the build '${l.needs.build}', which it does not have`);
  }));
  if (k.row.time && !k.time) wrong('its row has a time block and nobody fills it');
  if (k.row.band && !k.band) wrong('its row has a band block and nobody fills it');
  return k;
}

export function drawnKind<K extends AnyKind>(world: K, gpu: GpuPart): K & { gpu: GpuPart } {
  const wrong = (why: string) => refuse(world.id, why);
  const name = wgslName(world.id);
  for (const f of ['pose', 'matter']) if (!new RegExp(`\\bfn\\s+${name}_${f}\\s*\\(`).test(gpu.wgsl)) wrong(`its shader text has no function ${name}_${f}`);
  if (/@(group|binding)\b/.test(gpu.wgsl)) wrong('its shader text binds something; a kind binds nothing');
  return { ...world, gpu };
}
export function kind<S extends RowSpec, R extends object, P extends object = never, T extends SettingsSpec = Record<never, never>>(k: DrawnKind<S, R, P, T>): DrawnKind<S, R, P, T> {
  return drawnKind(worldKind(k), k.gpu) as DrawnKind<S, R, P, T>;
}

export const wgslName = (id: string): string => id.replaceAll('-', '_');
export type { RowSpec };
