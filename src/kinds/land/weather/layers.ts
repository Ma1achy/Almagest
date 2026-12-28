export const LAYER_FLOATS = 80, MOST_LAYERS = 5;
const f32 = Math.fround;
const product = (x: number, y: number) => f32(f32(x) * f32(y));
const FIRST = 74, EACH = 28;
const REPEAT = 16, wrap = (x: number, n: number) => x - n * Math.floor(x / n);
export function layerWords(sky: ArrayLike<number>, plans: ArrayLike<number>): ArrayBuffer {
  const out = new ArrayBuffer(4 * LAYER_FLOATS * MOST_LAYERS), n = Math.min(plans.length / 3, MOST_LAYERS), hours = sky[4]!;
  for (let g = 0; g < n; g++) {
    const q = (k: number) => sky[FIRST + EACH * plans[3 * g]! + k]!, f = new Float32Array(out, 4 * LAYER_FLOATS * g, LAYER_FLOATS), whole = new Int32Array(out, 4 * LAYER_FLOATS * g, LAYER_FLOATS), low = plans[3 * g + 1]!, high = plans[3 * g + 2]!;
    const key = q(0), base = q(1), top = q(2), ice = q(5), cell = q(6), lumpy = q(7), dir = q(9), turrets = q(10), fray = q(11), fall = q(12), long = q(17), tall = q(18), pouches = q(19), d = f32(top - base), deep = Math.max(d, f32(0.03)), ko = product(0.137, key);
    const x = -f32(q(20) * hours), y = -f32(q(21) * hours), across = (dir + 90) * Math.PI / 180, sn = Math.sin(across), cs = Math.cos(across);
    // source: Sheet::at and blk in weather/rust/src/shapes.rs use f32 lengths and offsets before computing the phase in f64.
    const at = (px: number, py: number, length: number, offset: number) => {
      const scale = 1 / f32(length), o = f32(offset);
      return [wrap(px * scale + 5.17 * o, REPEAT), wrap(py * scale - 2.31 * o, REPEAT), wrap(3.7 * o, REPEAT), scale];
    };
    const small = Math.min(product(0.40, cell), f32(product(0.85, deep) + f32(0.03)));
    f.set([base, top, q(4), ice, cell, lumpy, fray, 1, fall, q(13), q(14), q(22), base - fall * 1.15 - pouches - 0.12 * d, top + d * (1.7 * turrets + 0.25) + tall * 1.1, low, high - low]);
    f.set([long, tall, sn, cs, tall > 0 ? wrap((x * sn + y * cs) / long, 1) : 0, hours, 0, 0, wrap(x / 34, 1), wrap(y / 34, 1), 0, 0], 16); whole.set([Math.floor(x / 34), Math.floor(y / 34), key, 0], 28);
    for (let k = 0, length = small; k < 6; k++) {
      const offset = ko + product(1.7, k);
      const phase = k & 1 ? at(0.8 * x + 0.6 * y, 0.8 * y - 0.6 * x, length, offset) : at(x, y, length, offset);
      f.set(phase, 32 + 4 * k);
      length = product(length, 0.47);
    }
    [tall > 0 ? at(x, y, 7 * long, ko + 11) : [0, 0, 0, 0], at(x, y, 0.55, ko + 4), at(x, y, 0.21, ko + 5), at(x, y, 1.6, ko + 21), at(0, 0, 0.9, ko + 22), at(0, 0, 0.3, ko + 23)].forEach((v, k) => f.set(v, 56 + 4 * k));
  }
  return out;
}
