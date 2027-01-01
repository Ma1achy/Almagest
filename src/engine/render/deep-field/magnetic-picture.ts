import { scale } from '../../../core/math/vec';
import type { BodyEnvironment } from '../../../makers/cosmos/magnetism/face';
import type { FlatPoint, FlatScene, MarkShape } from '../debug-picture/scene';
import { drawFieldLines } from './lines';
import { drawAuroralOval } from './oval';

type Line = [startM: FlatPoint, endM: FlatPoint, abgr: number];
type Triangle = [firstM: FlatPoint, secondM: FlatPoint, thirdM: FlatPoint, abgr: number];
type Mark = [xM: number, yM: number, zM: number, abgr: number, sizePx: number, leastPx?: number, shape?: MarkShape, diameterM?: number];

export function magneticPicture(environment: BodyEnvironment) {
  const lines: Line[] = [], triangles: Triangle[] = [], marks: Mark[] = [];
  const out: Pick<FlatScene, 'line' | 'triangle' | 'mark'> = {
    line: (_frame, ...line) => { lines.push(line); },
    triangle: (_frame, ...triangle) => { triangles.push(triangle); },
    mark: (_frame, ...mark) => { marks.push(mark); },
  };
  const { field, inside } = environment;
  const fieldLines = drawFieldLines(out, 0, field);
  const oval = environment.kind === 'world'
    ? drawAuroralOval(out, 0, environment.oval, inside.shape.meanRadiusM, { starDirection: scale(environment.wind.radialVelocityMs, -1) })
    : undefined;
  return { drawing: { fieldLines, oval }, geometry: { lines, triangles, marks } };
}
