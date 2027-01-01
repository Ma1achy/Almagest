import { two } from '../../../../../core/math/det';
import { CELLS, nodeAt } from '../../../../../core/math/geometry/cube';

export const BANK_M = 30, BORDER = 12;
const SIDE = CELLS + 1, WIDTH = SIDE + 2 * BORDER;

export function neighbourhood(i: number, j: number, level: number, texelM: number, cell?: readonly [number, number, number]) {
  const page = { x0: i * CELLS - BORDER, y0: j * CELLS - BORDER, nx: WIDTH, ny: WIDTH };
  if (cell === undefined) return { page, x0: page.x0, y0: page.y0, width: WIDTH, left: BORDER, top: BORDER, side: SIDE };
  const extent = (start: number) => Math.max(Math.abs(nodeAt(level, start)), Math.abs(nodeAt(level, start + WIDTH - 1)));
  const u = extent(page.x0), v = extent(page.y0);
  // source: banks adds at least texelM / (1 + u² + v²) per step, rounded to binary32 below BANK_M.
  const minimumM = texelM / (1 + u * u + v * v) - BANK_M * two(-24);
  // source: the low ground sample reaches three nodes in each direction.
  const pad = minimumM > 0 ? Math.max(3, Math.ceil(BANK_M / minimumM)) : WIDTH;
  const [a, b, side] = cell;
  const width = Math.min(WIDTH, 2 * pad + side);
  const start = (at: number) => Math.min(WIDTH - width, Math.max(0, at - pad));
  const x = BORDER + a, y = BORDER + b;
  return { page, x0: page.x0 + start(x), y0: page.y0 + start(y), width, left: x - start(x), top: y - start(y), side };
}
