import { gridOf, type ClimateGrid } from './grid';

interface LevelBuffers {
  n: number;
  c: number;
  nb: Int32Array;
  parent: Int32Array;
  firstChild: Int32Array;
  inside: Float64Array;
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
      const firstChild = new Int32Array(canCoarsen ? c / 4 : 0);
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
        firstChild,
        inside: new Float64Array(levels.length ? c : 0),
        dif: new Float32Array(4 * c),
        adv: new Float32Array(levels.length ? 4 * c : 0),
        ownIn: new Float32Array(levels.length ? c : 0),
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
            firstChild[k] = c00;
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
    this.prepareEdges(dif, adv);
    this.prepareOwn(own);
  }

  prepareEdges(dif: Float32Array, adv: Float32Array): void {
    const levels = this.levels;
    levels[0]!.dif.set(dif);
    for (let l = 0; l < levels.length; l++) {
      const lv = levels[l]!;
      const ld = lv.dif, la = l === 0 ? adv : lv.adv;
      const weights = lv.w;
      for (let k = 0; k < weights.length; k++) weights[k] = ld[k]! + la[k]!;

      const next = levels[l + 1];
      if (!next) break;
      const { dif: downDif, adv: downAdv, inside } = next;
      for (let i = 0; i < next.c; i++) {
        const c00 = 4 * lv.firstChild[i]!, c10 = c00 + 4;
        const c01 = c00 + 4 * lv.n, c11 = c01 + 4;
        const k = 4 * i;
        downDif[k] = 0.5 * (ld[c00]! + ld[c01]!);
        downDif[k + 1] = 0.5 * (ld[c10 + 1]! + ld[c11 + 1]!);
        downDif[k + 2] = 0.5 * (ld[c00 + 2]! + ld[c10 + 2]!);
        downDif[k + 3] = 0.5 * (ld[c01 + 3]! + ld[c11 + 3]!);
        downAdv[k] = la[c00]! + la[c01]!;
        downAdv[k + 1] = la[c10 + 1]! + la[c11 + 1]!;
        downAdv[k + 2] = la[c00 + 2]! + la[c10 + 2]!;
        downAdv[k + 3] = la[c01 + 3]! + la[c11 + 3]!;
        inside[i] = la[c00 + 1]! + la[c00 + 3]! + la[c10]! + la[c10 + 3]!
          + la[c01 + 1]! + la[c01 + 2]! + la[c11]! + la[c11 + 2]!;
      }
    }
  }

  prepareOwn(own: Float32Array): void {
    const levels = this.levels;
    for (let l = 0; l < levels.length; l++) {
      const lv = levels[l]!;
      const ld = lv.dif, lo = l === 0 ? own : lv.ownIn;
      for (let i = 0; i < lv.c; i++) {
        const k = 4 * i;
        lv.own[i] = lo[i]! + ld[k]! + ld[k + 1]! + ld[k + 2]! + ld[k + 3]!;
      }
      const next = levels[l + 1];
      if (!next) break;
      const { inside, ownIn } = next;
      for (let i = 0; i < next.c; i++) {
        const c00 = lv.firstChild[i]!, c01 = c00 + lv.n;
        ownIn[i] = lo[c00]! + lo[c00 + 1]! + lo[c01]! + lo[c01 + 1]! - inside[i]!;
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
    let x = lv.t, t = lv.x;
    this.sweep(lv, b, x0, x);
    const sweeps = last ? 24 : 2;
    for (let s = 1; s < sweeps; s++) {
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
