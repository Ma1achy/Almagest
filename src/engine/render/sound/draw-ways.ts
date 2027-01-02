import { BAND_HZ } from '../../../makers/shared/sound/wave/bands';
import { SCREEN, Shape, type FlatScene } from '../debug-picture/scene';
import type { Ears } from '../../sound/room/faces';
import type { Solved } from '../../sound/room/solve';
import { metresIn, type TracedPath } from '../../sound/room/paths/straight';
import type { SoundWorld } from '../../sound/world';

// source: packed as unpack4x8unorm reads it (engine/render/debug-picture/pass.wgsl): alpha, blue, green, red.
const STRAIGHT = 0xffffe538, EDGE = 0xff40b8ff, THROUGH = 0xff6070ff, ONCE = 0xff55ff77, OFTEN = 0xffe860ff, STUFF = 0xff40ffff, EAR = 0xffffffff, SOURCE = 0xff50d8ff, GRID = 0x66786858;
const BANDS = [0xff3848ff, 0xff2880ff, 0xff20c8ff, 0xff40e890, 0xff90e838, 0xfff0c030, 0xffff8068, 0xffff60c8];
export function wayColour({ order, way }: TracedPath): number {
  if (order > 1) return OFTEN;
  if (order === 1) return ONCE;
  return way === 'through' ? THROUGH : way === 'edge' ? EDGE : STRAIGHT;
}

const LEFT = 16, TOP = 16, WIDE = 240, HIGH = 110, SPAN_DB = 60;
function drawTail(out: FlatScene, { tail }: Solved): void {
  const loudest = Math.max(...tail.energy.map(step => Math.max(...step))), last = tail.energy.length - 1;
  for (let i = 0; i <= 3; i++) out.line(SCREEN, [LEFT, TOP + i * HIGH / 3, 0.1], [LEFT + WIDE, TOP + i * HIGH / 3, 0.1], GRID);
  if (!(loudest > 0)) return;
  const at = (t: number, b: number): [number, number, number] => [LEFT + t / last * WIDE, TOP + HIGH * Math.min(1, -10 * Math.log10(Math.max(tail.energy[t]![b]! / loudest, 1e-30)) / SPAN_DB), 0.05];
  for (let b = 0; b < BAND_HZ.length; b++) for (let t = 1; t <= last; t++) out.line(SCREEN, at(t - 1, b), at(t, b), BANDS[b]!);
}

export function drawWays(out: FlatScene, world: SoundWorld, solved: Solved, ears: Ears): void {
  const space = out.space(world.frame), ear = metresIn(world, ears.place);
  out.mark(space, ...ear, EAR, 7, 3, Shape.diamond);
  for (const source of solved.heard) out.mark(space, ...metresIn(world, source.place), SOURCE, 6, 3, Shape.disc);
  for (const path of solved.paths) {
    path.points.slice(1).forEach((to, i) => { out.line(space, path.points[i]!, to, wayColour(path)); });
    for (const [x, y, z] of path.points.slice(1, -1)) out.mark(space, x, y, z, STUFF, 5, 2, Shape.cross);
  }
  drawTail(out, solved);
}
