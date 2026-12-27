/**
 * A kind: one sort of thing (a stone, a house, a deer), as one folder in src/kinds and one line in its list. It turns causes into plain records, says how
 * wrong each of its levels is, and gives a few shader functions. The engine chooses the level, asks for the work, draws, lights and joins.
 * docs/adding-a-kind.md walks through one; docs/modules.md has the reasons.
 */
import type { Region } from './surface/level/cluster';
import type { SurfaceError } from './surface/measure';
import type { Lamp } from '../core/light/lamp';
import type { Mist } from '../core/matter/mist';
import type { Fume } from '../core/matter/fume';
import type { Land } from '../kinds/planet/land/ground/relief';
import type { FrameKind, Vec3 } from '../core/camera/frames';
import type { BodyScene } from './worlds/scene';
import type { Bands } from '../core/light/bands';
import type { Moment } from '../universe/time/clock';
import type { ChangeOf, FieldId, Fields, OwnerOf } from './fields/index';
import type { Job } from './jobs';
import type { Growing } from './things/skeleton';
import type { Joints } from './things/joints';
import type { MaterialRow } from '../core/matter/types';
import type { Solid } from './solid/bodies';
import type { Way } from './way';
import type { BlockValues, RowSpec } from '../core/row-spec';

export type Quat = readonly [x: number, y: number, z: number, w: number];

/** Where something is: in a frame that is named, not held, for a turning ground is a new frame at every moment. */
export interface Place {
  /** Id of a frame (core/camera/frames.ts): the ground of a world, a star system, a galaxy. */
  frame: string;
  /** In that frame's unit, in double precision. */
  offset: Vec3;
  /** How its own axes lie in the frame. Get it from `standing(up, heading)` (stand.ts), never from the frame's axes: they are left-handed and a thing's are not. */
  turn: Quat;
  /** It moves: an ellipse, or a round over the land (way.ts). `offset` and `turn` are then what the way counts from. */
  way?: Way;
}

/** The part of a frame that is filled at one go. On a ground: a face of the cube, 2^level cells to a side, `at` = face, column, row. Elsewhere a cube of `at`. */
export interface Cell { frame: string; level: number; at: readonly [number, number, number]; /** Which of the kind's layers (Kind.place); 0 when left out. */ layer?: number }
/** Order and name of cells: never by arrival. */
export const cellKey = (c: Cell): string => `${c.frame}|${c.level}|${c.at.join()}|${c.layer ?? 0}`;

/**
 * One thing, or a patch of many small ones. An item is a patch, not a stone: its pieces are placed in 32-bit metres from the patch's own origin, so keep
 * a patch under a kilometre across.
 */
export interface Item<R, P = never> {
  /** Its number in the cell: the same thing has the same number, always. */
  n: number;
  place: Place;
  data: R;
  whole?: boolean;
  pieces?: readonly P[];
  /** Runs of pieces that lie close together, in their order, covering all of them. Each gets a level by its own distance, and is left out by itself when it is out of the picture. */
  groups?: readonly PieceGroup[];
  /** Factor on every group's place and radius, so that things of one form and different size can share one list. 1 when left out; the shader does the same to its corners. */
  size?: number;
}
/** `at`: middle on the item's axes, m; `reachM`: holds all that its pieces draw. */
export interface PieceGroup { count: number; at: readonly [number, number, number]; reachM: number; /** Which mesh its pieces are drawn with: 0 the level's own, then those of `more`. */ mesh?: number }

/** What a kind may know when it places its things. Same facts, same items: in any order, on any machine. */
export interface PlaceContext<S = unknown> {
  whole?: boolean;
  seed: number;
  settings: S;
  /** The world whose ground this is; absent between worlds. */
  body?: { id: string; radiusM: number; gravity: number; /** What its relief is made from. */ land?: Land };
  fields: Fields;
  /** 0 to 1, for this cell, this thing and this question, always the same. */
  chance(n: number, question: number): number;
  /** The same for another cell. */
  chanceIn(cell: Cell): (n: number, question: number) => number;
}

export interface Setting { default: number | boolean | string; range?: readonly [number, number]; choices?: readonly string[]; unit?: string; help: string }
export type SettingsSpec = Readonly<Record<string, Setting>>;
export type SettingsOf<T extends SettingsSpec> = { [K in keyof T]: T[K]['default'] extends boolean ? boolean : T[K]['default'] extends number ? number : string };

export interface Tally { count: number; what: string; tallM: number }
export interface Share<T> { share(): readonly T[] }
export interface MadeParts { groups: PieceGroup[]; pieces: object[]; reachM: number }
/** What a job hands back. `words` is for the kind's own shader functions (`it.made` is its first word), `index` draws from it. */
export interface Made { parts?: MadeParts; /** May be empty: then `corners` are drawn for each piece, 0 to corners - 1. */ index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer>; corners?: number; error?: SurfaceError; regions?: Region[] }
/** A thing from afar: an ellipsoid, lit as its mesh is. Area and phase follow from its shape, its turn, the suns and the eye. */
export interface PointForm {
  /** Half its length on each of its own axes, m. */
  halfM: readonly [number, number, number];
  /** Its middle on those axes, m; the thing's origin when left out. */
  at?: readonly [number, number, number];
  /** The mean of its whole outside. */
  material: MaterialRow;
  /** Share of the outline that is solid; 1 when left out. */
  filled?: number;
  /** Its lamps, spread over all of it: colour temperature, K, and mean share of a black body's light. */
  lamp?: readonly [kelvin: number, share: number];
}
/** Work on the graphics card, before a level may be shown. */
export interface Build<R> { estimateMs(r: R): number; encode(enc: GPUCommandEncoder, r: R): void }

/** Where the corners of a piece come from. */
export interface LevelMesh {
  omitted?: string;
  measuresWhole?: true;
  /** Corners drawn for each piece. With a job: only so many of those it made. When no job makes them: K_pose is asked for 0 .. corners - 1, three to a triangle. 0 without a job: this mesh has no part in the level. */
  corners?: number;
  /** Made before this level may be shown. Until then a coarser one draws. */
  needs?: { job?: string; build?: string };
}
export interface Level<R> extends LevelMesh {
  /** What this level gets wrong at worst: a length, and a share of the thing's light. */
  error(r: R): { lengthM: number; light: number };
  /** Memory on the graphics card, bytes. */
  bytes(r: R): number;
  /** Further meshes of the thing: pieces of a group with `mesh` m are drawn with more[m - 1]. As many in every level. In the shader `it.mesh` says which. */
  more?: readonly LevelMesh[];
  /** Chosen for the thing as one, by its nearest point, not for each group: far forms that stand for all of it. Only the first levels may. */
  whole?: true;
}

/**
 * Shader functions, with the kind's id in front (`-` becomes `_`; here K). They bind nothing. src/engine/kind.wgsl has the types.
 *   fn K_pose(it: Head, piece: u32, v: u32) -> Vertex       // a corner, in the item's axes and metres
 *   fn K_matter(it: Head, h: Hit, fp: f32) -> Matter        // what is there: only through mat_at
 * Given: K_read(it.row) and K_piece_read(piece), made from the two rows below. Piece i of a thing is at it.pieces + i * PIECE_WORDS.
 */
/**
 * `sky`: K_pose also says what share of the sky a corner sees (`corner_sky`, worked out by light/open.ts), and the engine lights it by that. `panes`: K_pose says whether a corner belongs
 * to a pane (`corner_pane`), and K_matter of a pane what light it lets through (`pane_through`). A pane is drawn into one of a pixel's four samples and stands for all of it; the others
 * show what is behind.
 */
/** `veil`: text for the light alone, with fn K_veil(it: Head, m: Matter, light: vec3f, p: vec3f, d: vec3f, far: f32) -> vec3f: what lies between the eye and the kind's own surface (m on the view's axes). It may use all that lights things. */
export interface GpuPart { wgsl: string; sky?: true; panes?: true; /** It may be smooth, as metal, ice, polished stone or a wet skin: what it mirrors is looked for in the picture, among the things and in the sky (surface/mirror.wgsl). */ gloss?: true; veil?: string }

export interface Kind<S extends RowSpec = RowSpec, R extends object = object, P extends object = object, T extends SettingsSpec = SettingsSpec> {
  id: string;
  /** Frames it may hang from. */
  under: readonly FrameKind[];
  settings?: T;
  /** Shows the same things as this kind, in another form: switched on with it, given its settings and its numbers of chance. */
  with?: string;
  /**
   * On by itself in such a scene, with these settings; null: not there. The one place where a kind says when it appears: ask only the scene's own record (its worlds, their land, air and
   * climate). Left out: only where a scene, a tool or a test names it (`Things.chosen`).
   */
  wanted?(scene: BodyScene): Partial<SettingsOf<T>> | null;
  refine?(item: Item<R, P>, parts: MadeParts): Item<R, P>;
  /** Its maker holds so much memory that only one worker may have it: its placing goes there too. Its own jobs say so by `alone`. */
  alone?: true;
  /** Off by default, and may not write a shared field while off. */
  imagined?: true;

  /**
   * Causes in, records out. Runs in a worker. Each layer is a lattice of cells about as wide as `cellM`, filled as far as `reachM` from the eye: small things in small
   * cells near by, large ones in large cells far out. `cell.layer` says which one is asked for.
   */
  place?: { layers: readonly { cellM: number; reachM: number; fromM?: number; applies?(land?: Land): boolean; /** Belongs to the ground's own surface until it stands there: that is told which cells are filled (light/carried.ts). */ carried?: true }[]; items(ctx: PlaceContext<SettingsOf<T>>, cell: Cell): Iterable<Item<R, P>>;
    steps?(ctx: PlaceContext<SettingsOf<T>>, cell: Cell): Iterable<Item<R, P> | Share<Item<R, P>> | undefined>;
    counts?(item: Item<R, P>): number;
    tally?(ctx: PlaceContext<SettingsOf<T>>, cell: Cell): Generator<undefined, Tally | null> };
  /** Radius round the item's origin that holds all it draws, m; never too small. */
  reachM(item: Item<R, P>): number;
  /** For whoever draws it as its axes, in lines. */
  grows?: Growing<R, P>;
  /** How high it, or a piece of it, stands over its foot, m: for whoever draws it as a mark. */
  heightM?(r: R, piece?: P): number;
  /** From how far to how far it, or a group of its pieces, can be seen, m; outside it takes no room in the picture, and no level is asked for that only a nearer one would need. */
  rangeM?(r: R): readonly [from: number, until: number];
  /** What stands for it when it is too small to be seen as a thing: then it stays, as a point of light. Without this it is left out. */
  point?(r: R): PointForm;
  /** The body that stands for it where only a ray meets it: in the mirror of water, outside the picture. Upright; `point` when left out. Without either no such ray meets it. */
  mean?(r: R): PointForm;
  /** Falling water, and cloud that belongs to the thing (surface/mist.ts): taken in by the march of the air. */
  mist?(r: R): readonly Mist[];
  /** Fire and smoke of the thing (surface/fume.ts), taken in by the march of the air too. */
  fume?(r: R): readonly Fume[];
  /** Small lamps that belong to the thing (surface/lamps.ts): they light the ground and the things about them. */
  lamps?(r: R): readonly Lamp[];
  /** What of it stops a body and bears a foot (solid/bodies.ts): the forms that are drawn. Left out: one goes through it, as through leaves and grass. */
  solid?: Solid<R, P>;
  /** Families of matter that its materials belong to (engine/matter/families), besides `plain`: only these are in its shaders. */
  matter?: readonly string[];
  /** Coarse to fine. Level 0 is always there: no job, no build. */
  levels: readonly Level<R>[];
  detailScale?(record: R): number;
  distributed?: true;
  previewLevel?(data: R): number | undefined;

  row: S;
  /** The fixed block; time and band blocks only where the row has them. */
  fixed(r: R): BlockValues<S, 'fixed'>;
  time?(r: R, t: Moment): BlockValues<S, 'time'>;
  band?(r: R, bands: Bands): BlockValues<S, 'band'>;
  /** Parts that move against one another. Written for each picture the thing is drawn in or throws a shadow into; `reachM` and the groups' radii must hold every pose. */
  joints?: Joints<R, Moment>;
  piece?: { row: RowSpec; values(p: P): Record<string, unknown> };

  /** Work off the page's thread (jobs.ts). */
  jobs?: Readonly<Record<string, Job<any, Made> & { /** The part of the record it depends on, when that is not all: what is the same for two things is made once. Give the same object again. */ of?(r: R): object }>>;
  builds?: Readonly<Record<string, Build<R>>>;
  /** Shared fields it reads when it places, owns, or changes (engine/fields). */
  fields?: { reads?: readonly FieldId[]; owns?: readonly OwnerOf[]; changes?: readonly ChangeOf[] };
  gpu?: GpuPart;
}

export type DrawnKind<S extends RowSpec = RowSpec, R extends object = object, P extends object = object, T extends SettingsSpec = SettingsSpec> = Kind<S, R, P, T> & { gpu: GpuPart };

export type AnyKind = Kind<any, any, any, any>;
export type AnyDrawnKind = AnyKind & { gpu: GpuPart };
export function* unrested<T extends object>(steps: Iterable<T | Share<T> | undefined>): Iterable<T> { for (const x of steps) if (x && !('share' in x)) yield x; }

const refuse = (id: string, why: string): never => { throw new Error(`Kind '${id}': ${why}`); };
/** Checks a kind and lets TypeScript work out its types from what is written. */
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
