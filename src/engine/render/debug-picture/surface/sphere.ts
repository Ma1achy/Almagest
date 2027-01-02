import { figureRadiusM } from '../../../../makers/cosmos/strange/radius';
import type { FigureSolution } from '../../../../makers/cosmos/strange/record';
import { direction } from '../../../../core/math/geometry/cube';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { FlatScene } from '../scene';
import { inFrame, standing } from '../../../../core/physics/frames/stand';

export { GROUND_SIDE } from './side';

// source: OURS, a quarter of a tile that finer ones hide is not drawn
export const isQuarterCovered = (covered: number, x: number, y: number, side: number) => (covered >> (2 * Math.floor(2 * y / side) + Math.floor(2 * x / side)) & 1) === 1;

export function gridFaces(side: number, triangle: (a: number, b: number, c: number, square: number) => void) {
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const a = y * (side + 1) + x, b = a + side + 1;
    triangle(a, a + 1, b, a);
    triangle(b, a + 1, b + 1, a);
  }
}

export function grid(out: FlatScene, frame: number, points: Vec3[], side: number, colour: number | ((at: number) => number)) {
  gridFaces(side, (a, b, c, square) => {
    const ink = typeof colour === 'number' ? colour : colour(square);
    out.triangle(frame, points[a]!, points[b]!, points[c]!, ink);
  });
}

export function ball(out: FlatScene, frame: number, at: Vec3, radiusM: number, colour: number, side: number, datum?: { readonly figure: FigureSolution }) {
  for (let face = 0; face < 6; face++) {
    const points: Vec3[] = [];
    for (let y = 0; y <= side; y++) for (let x = 0; x <= side; x++) {
      const d = direction(face, 2 * x / side - 1, 2 * y / side - 1);
      const distanceM = datum ? figureRadiusM(datum.figure, d) : radiusM;
      points.push([at[0] + distanceM * d[0], at[1] + distanceM * d[1], at[2] + distanceM * d[2]]);
    }
    grid(out, frame, points, side, colour);
  }
}

export function ring(out: FlatScene, frame: number, innerM: number, outerM: number, steps: number, pole?: Vec3) {
  const turn = pole && standing(pole.map(x => x / Math.hypot(...pole)) as Vec3);
  const inPlane = (x: number, y: number): Vec3 => turn ? inFrame(turn, [x, y, 0]) as Vec3 : [x, y, 0];
  let inside = inPlane(innerM, 0), outside = inPlane(outerM, 0);
  for (let i = 1; i <= steps; i++) {
    const angle = i * 2 * Math.PI / steps, x = Math.cos(angle), y = Math.sin(angle);
    const a = inPlane(innerM * x, innerM * y), b = inPlane(outerM * x, outerM * y);
    out.triangle(frame, inside, outside, a, 0xffcedae5);
    out.triangle(frame, outside, b, a, 0xffcedae5);
    inside = a; outside = b;
  }
}
