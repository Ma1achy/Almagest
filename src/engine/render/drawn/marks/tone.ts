export const MOST = .92;
export const coverOf = (shown: number, inkIsLight: boolean) => MOST * Math.min(Math.max(inkIsLight ? shown : 1 - shown, 0), 1);
export const DOTS = { ink: [.45, .27], dry: [.3, .2] } as const;
export const dotted = (cover: number, [from, room]: readonly [number, number]) => cover <= from ? cover : from + room * (1 - Math.exp((from - cover) / room));
export const areaFor = (cover: number) => -Math.log(1 - Math.min(cover, .985));

export class Cells {
  readonly nx: number; readonly ny: number;
  readonly want: Float32Array; readonly have: Float32Array; cut!: Float32Array;
  constructor(readonly w: number, readonly h: number, readonly px = 16) {
    this.nx = Math.ceil(w / px) + 1; this.ny = Math.ceil(h / px) + 1;
    this.want = new Float32Array(this.nx * this.ny); this.have = new Float32Array(this.nx * this.ny);
  }
  private spread(a: Float32Array, x: number, y: number, v: number) {
    const u = x / this.px, t = y / this.px, i = Math.floor(u), j = Math.floor(t), f = u - i, g = t - j;
    if (i < 0 || j < 0 || i + 1 >= this.nx || j + 1 >= this.ny) return;
    const o = j * this.nx + i;
    a[o]! += v * (1 - f) * (1 - g); a[o + 1]! += v * f * (1 - g); a[o + this.nx]! += v * (1 - f) * g; a[o + this.nx + 1]! += v * f * g;
  }
  offer(x: number, y: number, area: number) { this.spread(this.have, x, y, area); }
  wantFrom(cover: Float32Array) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.spread(this.want, x + .5, y + .5, areaFor(cover[y * this.w + x]!));
  }
  finish(rounds = 1) {
    const { nx, ny } = this, soft = (a: Float32Array) => {
      let q = a; for (let k = 0; k < rounds; k++) { const b = new Float32Array(q.length);
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = 0, n = 0;
          for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
            const a1 = i + u, b1 = j + v;
            if (a1 < 0 || b1 < 0 || a1 >= nx || b1 >= ny) continue;
            const k1 = (2 - Math.abs(u)) * (2 - Math.abs(v));
            s += k1 * q[b1 * nx + a1]!;
            n += k1;
          }
          b[j * nx + i] = s / n; } q = b; } return q; };
    const w = soft(this.want), h = soft(this.have); this.cut = w.map((x, i) => x / Math.max(h[i]!, 1e-6 * this.px * this.px));
    return this;
  }
  at(x: number, y: number) {
    const u = Math.min(Math.max(x / this.px, 0), this.nx - 1.001),
      t = Math.min(Math.max(y / this.px, 0), this.ny - 1.001),
      i = Math.floor(u),
      j = Math.floor(t),
      f = u - i,
      g = t - j,
      o = j * this.nx + i,
      c = this.cut;
    return (c[o]! * (1 - f) + c[o + 1]! * f) * (1 - g) + (c[o + this.nx]! * (1 - f) + c[o + this.nx + 1]! * f) * g;
  }
}
export const grown = (rank: number, cut: number, soft = .25) => Math.min(Math.max((cut * (1 + soft / 2) - rank) / (soft * Math.max(cut, 1e-6)), 0), 1);
