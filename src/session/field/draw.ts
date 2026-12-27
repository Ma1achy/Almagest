import { at, convert, type Frame, type Vec3 } from '../../core/camera/frames';
import { outward } from '../../engine/worlds/system/index';
import { groundColour } from '../../engine/debug-picture/cells';
import { SCREEN, Shape, type FlatScene } from '../../engine/debug-picture/scene';
import type { FieldPage } from '../../search/field/page';
import { inkAt, reading, say, type FieldScale } from './scale';
import type { FieldPointer } from './pointer';

/** Where a page is drawn: in a frame, round a place of it, and how its field stands among the chosen. */
export interface Stand {
  scene: FlatScene;
  frame: number;
  centre: Vec3;
  scale: FieldScale;
  pointer: FieldPointer;
  name: string;
  unit: string;
}
/** Heights drawn from a second field, on the scale of that field. */
export interface Raise { page: FieldPage; scale: FieldScale }

// source: a fifth of the half width lifts the field clearly and leaves the plane's shape
const LIFT = .3;
const UNDERSIDE = 2.4;

const told = (stand: Stand, value: number | string) => () => `${stand.name} ${say(value)} ${stand.unit}`.trim();
const lift = (raise: Raise | undefined, i: number) => {
  const value = raise && reading(raise.page, i);
  return value === null || value === undefined ? 0 : raise!.scale.share(value) - .5;
};

/** Cells of a square page of values: `place` puts node `i` in the frame. */
export function cells(stand: Stand, page: FieldPage, place: (i: number) => Vec3) {
  const { scene, frame, scale, pointer } = stand, { side } = page;
  const points = Array.from({ length: side * side }, (_, i) => place(i));
  for (let y = 0; y + 1 < side; y++) for (let x = 0; x + 1 < side; x++) {
    const a = y * side + x, corners = [a, a + 1, a + side, a + side + 1];
    const values = corners.map(i => reading(page, i));
    if (values.some(v => v === null)) continue;
    const colour = inkAt(page, a, scale, values[0]!);
    scene.triangle(frame, points[a]!, points[a + 1]!, points[a + side]!, colour);
    scene.triangle(frame, points[a + side]!, points[a + 1]!, points[a + side + 1]!, colour);
    corners.forEach((i, k) => pointer.see(scene, frame, points[i]!, told(stand, values[k]!)));
  }
}

/** A slice square to the frame's third axis, or across it. `metres`: of one unit of the page's positions, in the frame's. */
export function slice(stand: Stand, page: FieldPage, unitsPerPosition: number, across: boolean, sideStep: number, raise?: Raise) {
  const { positions, side } = page, mid = (side * side - 1) / 2;
  const centre = [0, 1, 2].map(k => positions[3 * mid + k]!);
  const half = Math.abs(positions[3 * (side - 1)]! - positions[0]!) / 2 * unitsPerPosition;
  cells(stand, page, i => {
    const p = [0, 1, 2].map(k => stand.centre[k]! + (positions[3 * i + k]! - centre[k]!) * unitsPerPosition) as Vec3;
    p[0] += sideStep * 2.2 * half;
    p[across ? 1 : 2] += lift(raise, i) * LIFT * half;
    return p;
  });
}

/** A slice of the web, whose positions are places of the universe. */
export function webSlice(stand: Stand, page: FieldPage, universe: Frame, sceneFrame: Frame, raise?: Raise) {
  const points: Vec3[] = [];
  for (let i = 0; i < page.values.length; i++) {
    const mpc = [0, 1, 2].map(k => page.positions[3 * i + k]!), cell = mpc.map(Math.floor) as Vec3;
    points.push(convert(at(universe, mpc.map((x, k) => (x - cell[k]!) * universe.cellSize!) as Vec3, cell), sceneFrame).offset);
  }
  const half = Math.hypot(...points[page.side - 1]!.map((x, k) => x - points[0]![k]!)) / 2;
  cells(stand, page, i => [points[i]![0], points[i]![1], points[i]![2] + lift(raise, i) * LIFT * half]);
}

/** A square of the disc or of the system seen from its own plane: positions in kpc, or in the record's metres. */
export function spaceSlice(stand: Stand, page: FieldPage, sideStep: number, raise?: Raise) {
  const flip = outward({ spec: { seed: page.seed! } } as Parameters<typeof outward>[0]);
  const up = flip([0, 0, 1]), half = Math.abs(page.positions[3 * (page.side - 1)]! - page.positions[0]!) / 2;
  const along = flip([1, 0, 0]);
  cells(stand, page, i => {
    const p = flip([0, 1, 2].map(k => page.positions[3 * i + k]!)), high = lift(raise, i) * LIFT * half;
    return p.map((x, k) => stand.centre[k]! + x + along[k]! * sideStep * 2.2 * half + up[k]! * high) as Vec3;
  });
}

/** An orbit or the middle lines of belts, coloured along the way. */
export function lines(stand: Stand, page: FieldPage) {
  const { scene, frame, scale, pointer } = stand, count = page.values.length;
  const each = count / Math.max(1, page.ids.length);
  const flip = outward({ spec: { seed: page.seed! } } as Parameters<typeof outward>[0]);
  const points = Array.from({ length: count }, (_, i) => flip([0, 1, 2].map(k => page.positions[3 * i + k]!))
    .map((x, k) => x + stand.centre[k]!) as Vec3);
  for (let i = 0; i < count; i++) {
    const value = reading(page, i);
    if (value === null) continue;
    pointer.see(scene, frame, points[i]!, told(stand, value));
    if ((i + 1) % each) scene.line(frame, points[i]!, points[i + 1]!, scale.colour(value));
    else scene.mark(frame, ...points[i]!, scale.colour(value), 5, 2, Shape.square);
  }
}

/** Marks of the regions, at their places in the disc; `unitsPerKpc`: scene units. */
export function marks(stand: Stand, page: FieldPage, unitsPerKpc: number, sideStep: number) {
  const { scene, frame, scale, pointer } = stand;
  for (let i = 0; i < page.values.length; i++) {
    const value = reading(page, i);
    if (value === null) continue;
    const p = [0, 1, 2].map(k => page.positions[3 * i + k]! * unitsPerKpc) as Vec3;
    scene.mark(frame, ...p, scale.colour(value), 6 + 3 * sideStep, 2, sideStep % 2 ? Shape.square : Shape.disc);
    pointer.see(scene, frame, p, told(stand, value));
  }
}

/** One number of a whole thing, written beside it: the `line`th of those written there. */
export function beside(stand: Stand, page: FieldPage, line: number, radiusM: number) {
  const value = page.values.length ? reading(page, 0) : null;
  if (value === null) return;
  const at = stand.pointer.front(stand.scene, stand.frame, stand.centre, radiusM);
  stand.scene.mark(stand.frame, ...at, stand.scale.colour(value), 8, 8, Shape.square);
  stand.scene.text(stand.frame, at, told(stand, value)(), 0xffffffff, 10, 14 * line);
  stand.pointer.see(stand.scene, stand.frame, at, told(stand, value));
}

/** One face of a ball's own field, just over the ball; several fields stand side by side. */
export function face(stand: Stand, page: FieldPage, radiusM: number, sideStep: number, raise?: Raise) {
  const place = (i: number) => {
    const r = radiusM * (1.002 + LIFT / 3 * lift(raise, i));
    const p = [0, 1, 2].map(k => stand.centre[k]! + page.positions[3 * i + k]! * r) as Vec3;
    p[0] += sideStep * UNDERSIDE * radiusM;
    return p;
  };
  cells(stand, page, place);
  if (page.flow) ticks(stand, page, place);
}

function ticks({ scene, frame, scale }: Stand, page: FieldPage, place: (i: number) => Vec3) {
  const { side, flow } = page, step = Math.max(1, (side - 1) >> 2);
  if (!(scale.fastest > 0)) return;
  const apart = Math.hypot(...place(step).map((x, k) => x - place(0)[k]!));
  for (let y = 0; y < side; y += step) for (let x = 0; x < side; x += step) {
    const i = y * side + x;
    if (reading(page, i) === null || !Math.hypot(flow![3 * i]!, flow![3 * i + 1]!, flow![3 * i + 2]!)) continue;
    const p = place(i);
    scene.line(frame, p, p.map((v, k) => v + flow![3 * i + k]! / scale.fastest * apart) as Vec3, 0xfff7f3eb);
  }
}

/** A patch of ground: coloured by the field where it has come, else as the ground itself. */
export function patch(stand: Stand | undefined, scene: FlatScene, frame: number, points: Vec3[], level: number,
  page: FieldPage | undefined, raise: Raise | undefined) {
  const side = Math.sqrt(points.length) - 1;
  const span = Math.hypot(...points[side]!.map((x, k) => x - points[0]![k]!));
  const place = (i: number) => {
    const p = points[i]!, high = lift(raise, i) * LIFT * span, r = Math.hypot(...p);
    return p.map(x => x * (1 + high / r)) as Vec3;
  };
  const moved = raise ? points.map((_, i) => place(i)) : points;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const a = y * (side + 1) + x, b = a + side + 1;
    const value = page && stand ? reading(page, a) : null;
    const colour = value === null ? groundColour(level) : inkAt(page!, a, stand!.scale, value);
    scene.triangle(frame, moved[a]!, moved[a + 1]!, moved[b]!, colour);
    scene.triangle(frame, moved[b]!, moved[a + 1]!, moved[b + 1]!, colour);
    if (value !== null) stand!.pointer.see(scene, frame, moved[a]!, told(stand!, value));
  }
}

export function outline(scene: FlatScene, frame: number, points: Vec3[]) {
  const side = Math.sqrt(points.length) - 1, at = (x: number, y: number) => points[y * (side + 1) + x]!;
  for (let i = 0; i < side; i++) for (const edge of [0, side]) {
    scene.line(frame, at(edge, i), at(edge, i + 1), 0xff392718);
    scene.line(frame, at(i, edge), at(i + 1, edge), 0xff392718);
  }
}

/** What the legend is written on, as the key of the cells is (engine/debug-picture/cells.ts). */
export function backing(scene: FlatScene, widthPx: number, heightPx: number) {
  const a = [6, 6, 0] as const, b = [6 + widthPx, 6, 0] as const, c = [6 + widthPx, 6 + heightPx, 0] as const, d = [6, 6 + heightPx, 0] as const;
  scene.triangle(SCREEN, a, b, c, 0xff000000);
  scene.triangle(SCREEN, a, c, d, 0xff000000);
}

/** A square of one colour among the legend's words. */
export function swatch(scene: FlatScene, x: number, y: number, colour: number) {
  scene.mark(SCREEN, x, y, 0, colour, 10, 10, Shape.square);
}
