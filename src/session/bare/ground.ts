import { CELLS, STORE, direction, nodeAt } from '../../core/cube';
import type { Vec3 } from '../../core/frames';
import { TEXEL_PX, type GroundView } from '../../kinds/planet/land/ask';
import { boundsKm, choose } from '../../kinds/planet/land/choose';
import type { Page } from '../../kinds/planet/land/pack';
import type { Land } from '../../kinds/planet/land/relief';
import { workerMaker, type PageMaker } from '../../kinds/planet/land/store';
import { PageTable, type PageName } from '../../kinds/planet/land/table';
import { levelColour } from '../../engine/flat-cells';
import type { FlatScene } from '../../engine/flat-scene';

// source: requested 2,000 ground patches, plus space for their parents
const ROOM = 3072;
const SIDE = 4;
// source: six faces of a cube, the first ground pages requested together
const BATCH = 6;
export function patchMesh(radiusM: number, { face, level, i, j }: PageName, page: Pick<Page, 'height' | 'midM'>) {
  const positions: Vec3[] = [];
  for (let y = 0; y <= CELLS; y += CELLS / SIDE) for (let x = 0; x <= CELLS; x += CELLS / SIDE) {
    const d = direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y));
    const r = radiusM + page.midM + page.height[2 * ((y + 1) * STORE + x + 1)]!;
    positions.push([d[0] * r, d[1] * r, d[2] * r]);
  }
  return positions;
}

export function grid(out: FlatScene, frame: number, points: Vec3[], side: number, colour: number) {
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const a = y * (side + 1) + x, b = a + side + 1;
    out.triangle(frame, points[a]!, points[a + 1]!, points[b]!, colour);
    out.triangle(frame, points[b]!, points[a + 1]!, points[b + 1]!, colour);
  }
}

export interface GroundDelivery { land: Land; radiusM: number; name: PageName; page: Page }

export class FlatGround {
  private readonly table = new PageTable(ROOM);
  private readonly heights = { low: new Float32Array(ROOM), high: new Float32Array(ROOM) };
  private readonly points: Vec3[][] = [];
  private readonly split = new Uint8Array(ROOM);
  private picture = 0;
  private readonly pending: PageName[] = [];
  private readonly answers: { name: PageName; page: Page }[] = [];
  error = '';
  late = 0;
  count = 0;
  constructor(readonly land: Land, readonly radiusM: number, private readonly wake: (page?: GroundDelivery) => void,
    private readonly maker: PageMaker = workerMaker()) {}

  draw(out: FlatScene, frame: number, view: GroundView) {
    const { radiusM, land, table, pending, answers } = this;
    for (const { name, page } of answers) {
      const slot = table.take(name, this.picture, true);
      if (slot < 0) {
        this.error = 'Ground page could not be stored';
        continue;
      }
      const bounds = boundsKm(page);
      this.heights.low[slot] = bounds.low; this.heights.high[slot] = bounds.high;
      this.points[slot] = patchMesh(radiusM, name, page);
    }
    answers.length = 0;
    this.picture++;
    const pages = choose(table, this.heights, 0, radiusM / 1000, [view], TEXEL_PX, ROOM);
    this.count = this.late = 0;
    this.split.fill(0);
    let finest = 0;
    for (const { name, slot } of pages) {
      if (slot < 0) {
        this.late++;
        if (this.error || pending.length >= BATCH) continue;
        if (pending.some(p => p.face === name.face && p.level === name.level && p.i === name.i && p.j === name.j)) continue;
        if (name.level && table.find({ ...name, level: name.level - 1, i: name.i >> 1, j: name.j >> 1 }) < 0) continue;
        pending.push(name);
        this.maker.ask({ land, radiusM, ...name }, page => {
          pending.splice(pending.indexOf(name), 1);
          answers.push({ name, page });
          this.wake({ land, radiusM, name, page });
        }, why => {
          pending.splice(pending.indexOf(name), 1);
          this.error = why;
          this.wake();
        });
        continue;
      }
      table.want(slot, this.picture);
      if (name.level) this.split[table.above(slot)]!++;
      finest = Math.max(finest, name.level);
    }
    for (const { name, slot } of pages) {
      if (slot < 0 || this.split[slot] === 4) continue;
      let parent = table.above(slot);
      while (parent >= 0 && this.split[parent] === 4) parent = table.above(parent);
      if (parent >= 0) continue;
      grid(out, frame, this.points[slot]!, SIDE, levelColour(name.level, 0, finest));
      this.count++;
    }
  }
  close() { this.maker.stop(); }
}
