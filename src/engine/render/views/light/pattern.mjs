// source: OURS, the sweeps of the rays repeat by 2 and 4, the tiles of the picture by 8 and 16
export const PERIODS = [2, 4, 8, 16];
const LONGEST = PERIODS.at(-1);
// source: OURS, eight repeats each way give each of its places 64 pixels to speak for it, and fewer than 24 let a crowd of stars speak
const REPEATS = 8, LEAST_SEEN = 24, WINDOW_PX = 64;
// source: Weber 1834, one level of 255 is the least step a screen shows
const LEAST = 1;
// source: Student 1908, a middle seven of its own errors from nothing is no chance among the places of any picture
const SURE = 7;
// source: ESTIMATE, a repeat that explains less than a third of what is uneven there is the grain of the thing itself
const LEAST_SHARE = .35;
// source: OURS, a shorter repeat stands for the longer ones that hold it
const SAME = .85;

// source: Rec. 709 luma of the displayed colour, in levels of 255
export function displayedLight(data, channels, widthPx, heightPx) {
  const values = new Float32Array(widthPx * heightPx);
  for (let n = 0, at = 0; n < values.length; n++, at += channels) values[n] = .2126 * data[at] + .7152 * data[at + 1] + .0722 * data[at + 2];
  return { widthPx, heightPx, values };
}

// source: a box as wide as the longest repeat holds each of them whole, so its mean is the light without them
function unevenOf({ widthPx, heightPx, values }) {
  const wide = widthPx + 1, sums = new Float64Array(wide * (heightPx + 1)), half = LONGEST / 2, uneven = new Float32Array(widthPx * heightPx).fill(NaN);
  for (let y = 0; y < heightPx; y++) for (let x = 0, row = 0; x < widthPx; x++) { row += values[y * widthPx + x]; sums[(y + 1) * wide + x + 1] = sums[y * wide + x + 1] + row; }
  const box = (x, y) => (sums[(y + LONGEST) * wide + x + LONGEST] - sums[y * wide + x + LONGEST] - sums[(y + LONGEST) * wide + x] + sums[y * wide + x]) / LONGEST ** 2;
  for (let y = half; y < heightPx - half; y++) for (let x = half; x < widthPx - half; x++) {
    // source: the mean of the four boxes about a pixel stands even to it on both sides
    const a = Math.min(x - half + 1, widthPx - LONGEST), b = Math.min(y - half + 1, heightPx - LONGEST);
    uneven[y * widthPx + x] = values[y * widthPx + x] - (box(x - half, y - half) + box(a, y - half) + box(x - half, b) + box(a, b)) / 4;
  }
  return uneven;
}

const middle = sorted => sorted.length ? sorted[sorted.length >> 1] : 0;
// source: Rousseeuw and Croux 1993, the middle distance from the middle, as wide as a normal spread
const spreadOf = (sorted, about) => 1.4826 * middle(Float32Array.from(sorted, v => Math.abs(v - about)).sort());

// source: OURS, the middle of each place of a repeat and not its mean, for stars and edges stand at any place but the dots of a lattice at one
function folded(uneven, widthPx, { x: x0, y: y0, widthPx: wide, heightPx: high }, period) {
  const cells = Array.from({ length: period ** 2 }, () => []);
  let n = 0;
  for (let y = y0; y < y0 + high; y++) for (let x = x0; x < x0 + wide; x++) {
    const v = uneven[y * widthPx + x];
    if (Number.isFinite(v)) { cells[(y % period) * period + x % period].push(v); n++; }
  }
  if (n < wide * high / 2 || cells.some(cell => cell.length < LEAST_SEEN)) return undefined;
  const middles = [], spreads = [];
  for (const cell of cells) { const sorted = Float32Array.from(cell).sort(), about = middle(sorted); middles.push(about); spreads.push(spreadOf(sorted, about) ** 2); }
  const mean = middles.reduce((a, b) => a + b) / middles.length, left = spreads.reduce((a, b) => a + b) / spreads.length;
  // source: Laplace 1818, the middle of n values of a normal spread errs by pi / 2n of its square
  const chance = Math.PI / 2 * left / (n / cells.length), power = Math.max(0, middles.reduce((sum, m) => sum + (m - mean) ** 2, 0) / middles.length - chance);
  // source: OURS, a lattice of single dots stands out in one place of the repeat alone, so the place farthest off decides
  const usual = middle([...middles].sort((a, b) => a - b)), most = Math.max(...middles.map(m => Math.abs(m - usual)));
  return { strength: Math.sqrt(power), most, share: most ** 2 / Math.max(most ** 2 + left, 1e-30), sure: most / Math.sqrt(Math.max(chance, 1e-30)) };
}

function likenessOf(uneven, widthPx, { x: x0, y: y0, widthPx: wide, heightPx: high }, period) {
  const apart = [], from = [];
  for (let y = y0; y < y0 + high - period; y++) for (let x = x0; x < x0 + wide - period; x++) {
    const a = uneven[y * widthPx + x], b = uneven[y * widthPx + x + period], c = uneven[(y + period) * widthPx + x];
    if (!Number.isFinite(a + b + c)) continue;
    apart.push(Math.abs(a - b), Math.abs(a - c)); from.push(Math.abs(a));
  }
  const mean = all => { all.sort((a, b) => a - b); const kept = all.slice(0, Math.ceil(.9 * all.length)); return kept.reduce((a, b) => a + b, 0) / Math.max(1, kept.length); };
  // source: OURS, two unlike values stand as far apart as the root of two of their spread
  return Math.max(0, 1 - mean(apart) / Math.max(Math.SQRT2 * mean(from), 1e-30));
}

export function findPatterns(field, { least = LEAST, windowPx = WINDOW_PX } = {}) {
  const uneven = unevenOf(field), short = PERIODS.filter(period => REPEATS * period <= windowPx), found = windowsFound(field, uneven, short, windowPx, least);
  for (const period of PERIODS) if (!short.includes(period)) for (const one of windowsFound(field, uneven, [period], REPEATS * period, least))
    if (!found.some(({ x, y, widthPx, heightPx }) => x < one.x + one.widthPx && one.x < x + widthPx && y < one.y + one.heightPx && one.y < y + heightPx)) found.push(one);
  return found.sort((a, b) => b.strength - a.strength);
}

function windowsFound({ widthPx, heightPx }, uneven, periods, windowPx, least) {
  const found = [];
  for (let y = 0; y + windowPx / 2 <= heightPx; y += windowPx) for (let x = 0; x + windowPx / 2 <= widthPx; x += windowPx) {
    const part = { x, y, widthPx: Math.min(windowPx, widthPx - x), heightPx: Math.min(windowPx, heightPx - y) };
    const told = periods.flatMap(periodPx => { const one = folded(uneven, widthPx, part, periodPx); return one ? [{ periodPx, ...one }] : []; });
    if (!told.length) continue;
    const strongest = Math.max(...told.map(({ strength }) => strength)), best = told.find(({ strength }) => strength >= SAME * strongest);
    if (best.most < least || best.sure < SURE || best.share < LEAST_SHARE) continue;
    found.push({ ...part, periodPx: best.periodPx, strength: best.strength, most: best.most, share: best.share, likeness: likenessOf(uneven, widthPx, part, best.periodPx) });
  }
  return found;
}
