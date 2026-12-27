export type Box = readonly [number, number, number, number];

export function* partsOfBox([x0, y0, x1, y1]: Box, sideM: number): Iterable<Box> {
  for (let j = Math.floor(y0 / sideM); j * sideM < y1; j++) for (let i = Math.floor(x0 / sideM); i * sideM < x1; i++)
    yield [Math.max(x0, i * sideM), Math.max(y0, j * sideM), Math.min(x1, (i + 1) * sideM), Math.min(y1, (j + 1) * sideM)];
}
