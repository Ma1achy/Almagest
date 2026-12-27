import type { Region } from '../surface/level/cluster';
import type { SurfaceError } from '../surface/measure';
import type { Lamp } from '../../core/light/lamp';
import type { Mist } from '../../core/matter/mist';
import type { Fume } from '../../core/matter/fume';
import type { Land } from '../../kinds/planet/land/ground/relief';
import type { FrameKind, Vec3 } from '../../core/camera/frames';
import type { BodyScene } from '../worlds/scene';
import type { Bands } from '../../core/light/bands';
import type { Moment } from '../../universe/time/clock';
import type { ChangeOf, FieldId, Fields, OwnerOf } from '../fields/index';
import type { Job } from '../jobs/queue';
import type { Growing } from './skeleton';
import type { Joints } from './joints';
import type { MaterialRow } from '../../core/matter/types';
import type { Solid } from '../solid/bodies';
import type { Way } from '../ways/way';
import type { BlockValues, RowSpec } from '../../core/row-spec';
import { type Build } from '../jobs/build.gpu';

export type Quat = readonly [x: number, y: number, z: number, w: number];

export interface Place {
  frame: string;
  offset: Vec3;
  turn: Quat;
  way?: Way;
}

export interface Cell { frame: string; level: number; at: readonly [number, number, number];   layer?: number }
export const cellKey = (c: Cell): string => `${c.frame}|${c.level}|${c.at.join()}|${c.layer ?? 0}`;

export interface Item<R, P = never> {
  n: number;
  place: Place;
  data: R;
  whole?: boolean;
  pieces?: readonly P[];
  groups?: readonly PieceGroup[];
  size?: number;
}
/** `at`: middle on the item's axes, m; `reachM`: holds all that its pieces draw. */
export interface PieceGroup { count: number; at: readonly [number, number, number]; reachM: number;   mesh?: number }

export interface PlaceContext<S = unknown> {
  whole?: boolean;
  seed: number;
  settings: S;
  body?: { id: string; radiusM: number; gravity: number;   land?: Land };
  fields: Fields;
  /** 0 to 1, for this cell, this thing and this question, always the same. */
  chance(n: number, question: number): number;
  chanceIn(cell: Cell): (n: number, question: number) => number;
}

export interface Setting { default: number | boolean | string; range?: readonly [number, number]; choices?: readonly string[]; unit?: string; help: string }
export type SettingsSpec = Readonly<Record<string, Setting>>;
export type SettingsOf<T extends SettingsSpec> = { [K in keyof T]: T[K]['default'] extends boolean ? boolean : T[K]['default'] extends number ? number : string };

export interface Tally { count: number; what: string; tallM: number }
export interface Share<T> { share(): readonly T[] }
export interface MadeParts { groups: PieceGroup[]; pieces: object[]; reachM: number }
export interface Made { parts?: MadeParts;   index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer>; corners?: number; error?: SurfaceError; regions?: Region[] }
export interface PointForm {
  halfM: readonly [number, number, number];
  /** Its middle on those axes, m; the thing's origin when left out. */
  at?: readonly [number, number, number];
  material: MaterialRow;
  filled?: number;
  lamp?: readonly [kelvin: number, share: number];
}

export interface LevelMesh {
  omitted?: string;
  measuresWhole?: true;
  corners?: number;
  needs?: { job?: string; build?: string };
}
export interface Level<R> extends LevelMesh {
  error(r: R): { lengthM: number; light: number };
  bytes(r: R): number;
  more?: readonly LevelMesh[];
  whole?: true;
}

/**
 * Shader functions, with the kind's id in front (`-` becomes `_`; here K). They bind nothing. src/engine/shaders/kind.wgsl has the types.
 *   fn K_pose(it: Head, piece: u32, v: u32) -> Vertex       // a corner, in the item's axes and metres
 *   fn K_matter(it: Head, h: Hit, fp: f32) -> Matter        // what is there: only through mat_at
 * Given: K_read(it.row) and K_piece_read(piece), made from the two rows below. Piece i of a thing is at it.pieces + i * PIECE_WORDS.
 */
/** `veil`: text for the light alone, with fn K_veil(it: Head, m: Matter, light: vec3f, p: vec3f, d: vec3f, far: f32) -> vec3f: what lies between the eye and the kind's own surface (m on the view's axes). It may use all that lights things. */
export interface GpuPart { wgsl: string; sky?: true; panes?: true;   gloss?: true; veil?: string }

export interface Kind<S extends RowSpec = RowSpec, R extends object = object, P extends object = object, T extends SettingsSpec = SettingsSpec> {
  id: string;
  under: readonly FrameKind[];
  settings?: T;
  with?: string;
  wanted?(scene: BodyScene): Partial<SettingsOf<T>> | null;
  refine?(item: Item<R, P>, parts: MadeParts): Item<R, P>;
  alone?: true;
  imagined?: true;

  place?: { layers: readonly { cellM: number; reachM: number; fromM?: number; applies?(land?: Land): boolean;   carried?: true }[]; items(ctx: PlaceContext<SettingsOf<T>>, cell: Cell): Iterable<Item<R, P>>;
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
  previewLevel?(data: R): number | undefined;

  row: S;
  fixed(r: R): BlockValues<S, 'fixed'>;
  time?(r: R, t: Moment): BlockValues<S, 'time'>;
  band?(r: R, bands: Bands): BlockValues<S, 'band'>;
  joints?: Joints<R, Moment>;
  piece?: { row: RowSpec; values(p: P): Record<string, unknown> };

  jobs?: Readonly<Record<string, Job<any, Made> & {   of?(r: R): object }>>;
  builds?: Readonly<Record<string, Build<R>>>;
  fields?: { reads?: readonly FieldId[]; owns?: readonly OwnerOf[]; changes?: readonly ChangeOf[] };
  gpu?: GpuPart;
}

export type DrawnKind<S extends RowSpec = RowSpec, R extends object = object, P extends object = object, T extends SettingsSpec = SettingsSpec> = Kind<S, R, P, T> & { gpu: GpuPart };

export type AnyKind = Kind<any, any, any, any>;
export type AnyDrawnKind = AnyKind & { gpu: GpuPart };
export function* unrested<T extends object>(steps: Iterable<T | Share<T> | undefined>): Iterable<T> { for (const x of steps) if (x && !('share' in x)) yield x; }

const refuse = (id: string, why: string): never => { throw new Error(`Kind '${id}': ${why}`); };
export function worldKind<S extends RowSpec, R extends object, P extends object = never, T extends SettingsSpec = Record<never, never>>(k: Kind<S, R, P, T>): Kind<S, R, P, T> {
  const wrong = (why: string) => refuse(k.id, why);
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(k.id)) wrong('an id has small letters and figures, joined by -');
  const first = k.levels[0] ?? wrong('it has no level');
  if (first.needs || first.more?.some(m => m.needs)) wrong('level 0 may need nothing: it is what is drawn while everything else is being made');
  k.levels.forEach((l, i) => {
    if ((l.more?.length ?? 0) !== (first.more?.length ?? 0)) wrong(`level ${i} has ${1 + (l.more?.length ?? 0)} meshes and level 0 has ${1 + (first.more?.length ?? 0)}: a mesh without a part in a level has corners 0`);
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
