import { latticeWeather } from '../../../../core/random/lattice.twin';

// source: OURS, the walls between bubbles and holes of three sizes, thick where the great ones meet and torn by noise; MEASURED by eye on Ondulacao a chegar a praia do Porto Santo (Commons), holes of some 5 to 50 cm. A texel holds which share of the foam goes before it does, so what stands when a share is left covers just that share of the tile
export const NET_TEXELS = 512, NET_M = 4, NET_LEVELS = 10;
const SEED = 911, WORD = 2 ** 32, STEPS = 2 ** 16;
const WALLS = [[7, 1], [17, 0.55], [43, 0.28]] as const;
const WARPS = [[9, 0.2], [23, 0.07], [61, 0.03]] as const;
const TEARS = [[11, 0.55], [37, 0.35], [97, 0.15]] as const;
const chance = (x: number, y: number, cells: number, which: number) => latticeWeather((x + cells) % cells, (y + cells) % cells, which, SEED) / WORD;

function noise(cells: number, which: number) {
  const side = NET_TEXELS, field = new Float32Array(side * side), knots = Float32Array.from({ length: cells * cells }, (_, i) => 2 * chance(i % cells, Math.floor(i / cells), cells, which) - 1);
  const at = Array.from({ length: side }, (_, i) => { const u = (i + 0.5) / side * cells, low = Math.floor(u), f = u - low; return { low, next: (low + 1) % cells, f: f * f * f * (f * (6 * f - 15) + 10) }; });
  for (let y = 0, i = 0; y < side; y++) for (let x = 0; x < side; x++, i++) {
    const a = at[x]!, b = at[y]!, row = (r: number) => knots[r * cells + a.low]! * (1 - a.f) + knots[r * cells + a.next]! * a.f;
    field[i] = row(b.low) * (1 - b.f) + row(b.next) * b.f;
  }
  return field;
}
const sum = (parts: readonly (readonly [number, number])[], which: number) => parts.map(([cells, much], i) => ({ much, of: noise(cells, which + i) }));
const read = (parts: ReturnType<typeof sum>, i: number) => parts.reduce((all, { much, of }) => all + much * of[i]!, 0);

// source: OURS, a wall stands half the way between the two nearest points, across the line that joins them
function wallM(xM: number, yM: number, cells: number, points: Float32Array) {
  const cellM = NET_M / cells, u = xM / cellM, v = yM / cellM, a = Math.floor(u), b = Math.floor(v);
  let first = 99, second = 99, x1 = 0, y1 = 0, x2 = 0, y2 = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const k = 2 * (((b + j + cells) % cells) * cells + (a + i + cells) % cells), x = a + i + points[k]! - u, y = b + j + points[k + 1]! - v, far = x * x + y * y;
    if (far < first) { second = first; x2 = x1; y2 = y1; first = far; x1 = x; y1 = y; } else if (far < second) { second = far; x2 = x; y2 = y; }
  }
  return cellM * 0.5 * (second - first) / (Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2) + 1e-9);
}

let kept: readonly Uint8Array<ArrayBuffer>[] | undefined;
export function shoreNetLevels(): readonly Uint8Array<ArrayBuffer>[] {
  if (kept) return kept;
  const side = NET_TEXELS, warpX = sum(WARPS, 1), warpY = sum(WARPS, 4), tears = sum(TEARS, 7), net = new Float32Array(side * side).fill(99);
  WALLS.forEach(([cells, thick], n) => {
    const points = Float32Array.from({ length: 2 * cells * cells }, (_, k) => chance((k >> 1) % cells, Math.floor((k >> 1) / cells), cells, 20 + 2 * n + (k & 1))), uneven = noise(13, 30 + n);
    for (let i = 0; i < net.length; i++) {
      const xM = ((i % side + 0.5) / side * NET_M + read(warpX, i) + NET_M) % NET_M, yM = ((Math.floor(i / side) + 0.5) / side * NET_M + read(warpY, i) + NET_M) % NET_M;
      net[i] = Math.min(net[i]!, wallM(xM, yM, cells, points) / (thick * (1 + 0.75 * uneven[i]!)));
    }
  });
  let mean = 0, square = 0;
  for (const wall of net) { mean += wall / net.length; square += wall * wall / net.length; }
  const spread = Math.sqrt(square - mean * mean);
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < net.length; i++) { const torn = net[i]! / spread + read(tears, i); net[i] = torn; low = Math.min(low, torn); high = Math.max(high, torn); }
  const step = (x: number) => Math.min(STEPS - 1, Math.floor((x - low) / (high - low) * STEPS)), less = new Float64Array(STEPS + 1);
  for (const x of net) less[step(x) + 1]!++;
  for (let k = 0; k < STEPS; k++) less[k + 1]! += less[k]!;
  const levels = [Uint8Array.from(net, x => Math.round(255 * less[step(x)]! / net.length))];
  for (let n = side / 2; n >= 1; n /= 2) {
    const finer = levels.at(-1)!;
    levels.push(Uint8Array.from({ length: n * n }, (_, i) => { const at = 2 * (Math.floor(i / n) * 2 * n + i % n); return Math.round((finer[at]! + finer[at + 1]! + finer[at + 2 * n]! + finer[at + 2 * n + 1]!) / 4); }));
  }
  return kept = levels;
}
