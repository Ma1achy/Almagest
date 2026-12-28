import { gridOf, type ClimateGrid } from './grid';

interface LevelBuffers {
  n: number;
  c: number;
  nb: Int32Array;
  parent: Int32Array;
  dif: Float32Array;
  adv: Float32Array;
  ownIn: Float32Array;
  w: Float32Array;
  own: Float32Array;
  x: Float32Array;
  t: Float32Array;
  r: Float32Array;
  y: Float32Array;
}

// source: deterministic fixed-count geometric multigrid solver (photoreal/tools/objects/planet-climate/src/grid.rs Tower)
export class Tower {
  private readonly levels: LevelBuffers[];

  constructor(grid: ClimateGrid) {
    const levels: LevelBuffers[] = [];
    let n = grid.n;
    let nb: Int32Array = grid.nb;
    for (;;) {
      const c = 6 * n * n;
      const canCoarsen = n > 4 && (n & 1) === 0;
      const parent = new Int32Array(canCoarsen ? c : 0);
      if (canCoarsen) {
        const m = n >> 1, n2 = n * n, m2 = m * m;
        for (let s = 0; s < 6; s++) {
          for (let y = 0; y < n; y++) {
            for (let x = 0; x < n; x++) {
              parent[s * n2 + y * n + x] = s * m2 + (y >> 1) * m + (x >> 1);
            }
          }
        }
      }
      levels.push({
        n,
        c,
        nb,
        parent,
        dif: new Float32Array(4 * c),
        adv: new Float32Array(4 * c),
        ownIn: new Float32Array(c),
        w: new Float32Array(4 * c),
        own: new Float32Array(c),
        x: new Float32Array(c),
        t: new Float32Array(c),
        r: new Float32Array(c),
        y: new Float32Array(c),
      });
      if (!canCoarsen) break;
      const m = n >> 1, n2 = n * n, m2 = m * m;
      const nextNb = new Int32Array(4 * 6 * m2);
      for (let s = 0; s < 6; s++) {
        for (let y = 0; y < m; y++) {
          for (let x = 0; x < m; x++) {
            const k = s * m2 + y * m + x;
            const c00 = s * n2 + (2 * y) * n + 2 * x;
            const c10 = c00 + 1;
            const c01 = c00 + n;
            nextNb[4 * k] = parent[nb[4 * c00]!]!;
            nextNb[4 * k + 1] = parent[nb[4 * c10 + 1]!]!;
            nextNb[4 * k + 2] = parent[nb[4 * c00 + 2]!]!;
            nextNb[4 * k + 3] = parent[nb[4 * c01 + 3]!]!;
          }
        }
      }
      n = m;
      nb = nextNb;
    }
    this.levels = levels;
  }

  prepare(dif: Float32Array, adv: Float32Array, own: Float32Array): void {
    const levels = this.levels;
    const L = levels.length;
    levels[0]!.dif.set(dif);
    levels[0]!.adv.set(adv);
    levels[0]!.ownIn.set(own);

    for (let l = 0; l < L; l++) {
      const lv = levels[l]!;
      const c = lv.c, ld = lv.dif, la = lv.adv, lo = lv.ownIn, lw = lv.w, lOwn = lv.own;
      for (let i = 0; i < c; i++) {
        const o4 = 4 * i;
        const d0 = ld[o4]!, d1 = ld[o4 + 1]!, d2 = ld[o4 + 2]!, d3 = ld[o4 + 3]!;
        lw[o4] = d0 + la[o4]!;
        lw[o4 + 1] = d1 + la[o4 + 1]!;
        lw[o4 + 2] = d2 + la[o4 + 2]!;
        lw[o4 + 3] = d3 + la[o4 + 3]!;
        lOwn[i] = lo[i]! + d0 + d1 + d2 + d3;
      }
      if (l + 1 === L) break;
      const next = levels[l + 1]!;
      const n = lv.n, m = next.n, n2 = n * n, m2 = m * m;
      const d2 = next.dif, a2 = next.adv, o2 = next.ownIn;
      for (let s = 0; s < 6; s++) {
        for (let y = 0; y < m; y++) {
          for (let q = 0; q < m; q++) {
            const k = s * m2 + y * m + q;
            const c00 = s * n2 + (2 * y) * n + 2 * q;
            const c10 = c00 + 1;
            const c01 = c00 + n;
            const c11 = c01 + 1;
            const k4 = 4 * k;
            d2[k4] = 0.5 * (ld[4 * c00]! + ld[4 * c01]!);
            d2[k4 + 1] = 0.5 * (ld[4 * c10 + 1]! + ld[4 * c11 + 1]!);
            d2[k4 + 2] = 0.5 * (ld[4 * c00 + 2]! + ld[4 * c10 + 2]!);
            d2[k4 + 3] = 0.5 * (ld[4 * c01 + 3]! + ld[4 * c11 + 3]!);

            a2[k4] = la[4 * c00]! + la[4 * c01]!;
            a2[k4 + 1] = la[4 * c10 + 1]! + la[4 * c11 + 1]!;
            a2[k4 + 2] = la[4 * c00 + 2]! + la[4 * c10 + 2]!;
            a2[k4 + 3] = la[4 * c01 + 3]! + la[4 * c11 + 3]!;

            const inside =
              la[4 * c00 + 1]! + la[4 * c00 + 3]! +
              la[4 * c10]! + la[4 * c10 + 3]! +
              la[4 * c01 + 1]! + la[4 * c01 + 2]! +
              la[4 * c11]! + la[4 * c11 + 2]!;
            o2[k] = lo[c00]! + lo[c10]! + lo[c01]! + lo[c11]! - inside;
          }
        }
      }
    }
  }

  run(b: Float32Array, x: Float32Array, cycles: number): void {
    for (let cyc = 0; cyc < cycles; cyc++) {
      this.cycle(0, b, x);
    }
  }

  solve(
    dif: Float32Array,
    adv: Float32Array,
    own: Float32Array,
    b: Float32Array,
    x: Float32Array,
    cycles: number,
  ): void {
    this.prepare(dif, adv, own);
    this.run(b, x, cycles);
  }

  private sweep(lv: LevelBuffers, b: Float32Array, x: Float32Array, t: Float32Array): void {
    const c = lv.c, nb = lv.nb, w = lv.w, own = lv.own;
    for (let i = 0; i < c; i++) {
      const o4 = 4 * i;
      const s =
        b[i]! +
        w[o4]! * x[nb[o4]!]! +
        w[o4 + 1]! * x[nb[o4 + 1]!]! +
        w[o4 + 2]! * x[nb[o4 + 2]!]! +
        w[o4 + 3]! * x[nb[o4 + 3]!]!;
      const denom = own[i]! > 1e-20 ? own[i]! : 1e-20;
      t[i] = x[i]! + 0.85 * (s / denom - x[i]!);
    }
  }

  private cycle(l: number, b: Float32Array, x0: Float32Array): void {
    const lv = this.levels[l]!;
    const last = l + 1 === this.levels.length;
    const c = lv.c;
    let x = lv.x, t = lv.t;
    x.set(x0);
    const sweeps = last ? 24 : 2;
    for (let s = 0; s < sweeps; s++) {
      this.sweep(lv, b, x, t);
      const tmp = x; x = t; t = tmp;
    }
    if (!last) {
      const next = this.levels[l + 1]!;
      const r = next.r, y = next.y, parent = lv.parent;
      r.fill(0);
      const nb = lv.nb, w = lv.w, own = lv.own;
      for (let i = 0; i < c; i++) {
        const o4 = 4 * i;
        const e =
          b[i]! - own[i]! * x[i]! +
          w[o4]! * x[nb[o4]!]! +
          w[o4 + 1]! * x[nb[o4 + 1]!]! +
          w[o4 + 2]! * x[nb[o4 + 2]!]! +
          w[o4 + 3]! * x[nb[o4 + 3]!]!;
        const idx = parent[i]!;
        r[idx] = r[idx]! + e;
      }
      y.fill(0);
      this.cycle(l + 1, r, y);
      if (l > 0) this.cycle(l + 1, r, y);
      for (let i = 0; i < c; i++) {
        x[i] = x[i]! + y[parent[i]!]!;
      }
      for (let s = 0; s < 2; s++) {
        this.sweep(lv, b, x, t);
        const tmp = x; x = t; t = tmp;
      }
    }
    x0.set(x);
  }
}

const towerCache = new Map<number, Tower>();

export function towerOf(n: number): Tower {
  let t = towerCache.get(n);
  if (!t) {
    t = new Tower(gridOf(n));
    towerCache.set(n, t);
  }
  return t;
}
