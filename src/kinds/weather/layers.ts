/**
 * The numbers of whole-weather's layers for kinds/weather/march/layers.wgsl. Their patterns have drifted for weeks: where the eye stands in each is worked out here, in 64 bits, and only what is left of a repeat goes to the
 * chip, which adds the way from the eye. The billows repeat every 16 cells (core/src/noise.rs Block); the lattice of holes does not, and goes as a whole square and the rest of it.
 */
export const LAYER_FLOATS = 80, MOST_LAYERS = 5;
/** Numbers of a layer in what the core's `whole_sky` gives (tell.rs), and where the first begins. */
const FIRST = 74, EACH = 28;
const REPEAT = 16, wrap = (x: number, n: number) => x - n * Math.floor(x / n);
/** `sky`: of `whole_sky`; `plans`: of `whole_plans`, three numbers a layer. The layers stand in the order of `plans`, as their pages do. */
export function layerWords(sky: ArrayLike<number>, plans: ArrayLike<number>): ArrayBuffer {
  const out = new ArrayBuffer(4 * LAYER_FLOATS * MOST_LAYERS), n = Math.min(plans.length / 3, MOST_LAYERS), hours = sky[4]!;
  for (let g = 0; g < n; g++) {
    const q = (k: number) => sky[FIRST + EACH * plans[3 * g]! + k]!, f = new Float32Array(out, 4 * LAYER_FLOATS * g, LAYER_FLOATS), whole = new Int32Array(out, 4 * LAYER_FLOATS * g, LAYER_FLOATS), low = plans[3 * g + 1]!, high = plans[3 * g + 2]!;
    const key = q(0), base = q(1), top = q(2), ice = q(5), cell = q(6), lumpy = q(7), dir = q(9), turrets = q(10), fray = q(11), fall = q(12), long = q(17), tall = q(18), pouches = q(19), d = top - base, deep = Math.max(d, 0.03), ko = Math.fround(0.137 * key);
    // The way they have gone is rounded to 32 bits, as the core has it: the pages are made with that, and grain and page must not part.
    const x = -Math.fround(q(20) * hours), y = -Math.fround(q(21) * hours), across = (dir + 90) * Math.PI / 180, sn = Math.sin(across), cs = Math.cos(across);
    /** `blk` of shapes.rs: size l, offset o, of a place whose origin lies at (px, py). */
    const at = (px: number, py: number, l: number, o: number) => [wrap(px / l + 5.17 * o, REPEAT), wrap(py / l - 2.31 * o, REPEAT), wrap(3.7 * o, REPEAT), 1 / l], small = Math.min(0.40 * cell, 0.85 * deep + 0.03);
    f.set([base, top, q(4), ice, cell, lumpy, fray, 1, fall, q(13), q(14), q(22), base - fall * 1.15 - pouches - 0.12 * d, top + d * (1.7 * turrets + 0.25) + tall * 1.1, low, high - low]);
    f.set([long, tall, sn, cs, tall > 0 ? wrap((x * sn + y * cs) / long, 1) : 0, hours, 0, 0, wrap(x / 34, 1), wrap(y / 34, 1), 0, 0], 16); whole.set([Math.floor(x / 34), Math.floor(y / 34), key, 0], 28);
    for (let k = 0, l = small; k < 6; k++, l *= 0.47) f.set(k & 1 ? at(0.8 * x + 0.6 * y, 0.8 * y - 0.6 * x, l, ko + 1.7 * k) : at(x, y, l, ko + 1.7 * k), 32 + 4 * k);
    [tall > 0 ? at(x, y, 7 * long, ko + 11) : [0, 0, 0, 0], at(x, y, 0.55, ko + 4), at(x, y, 0.21, ko + 5), at(x, y, 1.6, ko + 21), at(0, 0, 0.9, ko + 22), at(0, 0, 0.3, ko + 23)].forEach((v, k) => f.set(v, 56 + 4 * k));
  }
  return out;
}
