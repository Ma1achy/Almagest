import { type Wind, Sand, scatter } from './erosion/sand.ts';
import { sat, smooth } from '../../surfaces/core.ts';
import { soften } from './erosion/dunes.ts';
import { Cliffs, type CliffSpec } from './erosion/scarps.ts';
import { type Look, mottle } from './scene.ts';
import { keep } from './store.ts';
import { Tile } from './tile.ts';
export interface DriftSpec extends CliffSpec {    x: number; y: number; winds: Wind[]; mean: number; turns: number }
export class SandedCliffs extends Cliffs {
  drift: Tile; q: DriftSpec; L: number;
  constructor(q: DriftSpec) {
    super(q); this.q = q; const n = 512, dx = 5, _L = this.L = n * dx; void _L;
    // source: the solve keeps its sand, whose mean depth is what the wind finds
    if (q.coarse) { this.drift = new Tile(new Float32Array(1).fill(q.mean), 1, _L, false); return; }
    this.drift = new Tile(keep(`drift-${q.seed}-${q.age}-${q.x}-${q.y}-${q.turns}`, () => {
      const base = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const e = Math.min(i, j, n - 1 - i, n - 1 - j) * dx; base[j * n + i] = 4 + (super.height(q.x + (i + 0.5) * dx, q.y + (j + 0.5) * dx, dx) - 4) * smooth(0, 160, e); }
      const s = new Sand({ n, dx, winds: q.winds, ls: dx, threshold: 0.35, spell: 60, rest: Math.tan(33.5 * Math.PI / 180) }, scatter(n, q.mean, 2.5, 11, 8), base); for (let k = 0; k < base.length; k++) if (base[k]! > 45) s.h[k] = 0; s.slip(4); s.run(q.turns); s.slip(20); return soften(s.h, n); }), n, dx, false);
  }
  sand(x: number, y: number, fp: number): number { const u = x - this.q.x, v = y - this.q.y, e = Math.min(u, v, this.L - u, this.L - v); if (e <= 0) return 0; return Math.max(0, this.drift.at(u, v, fp) - 0.05) * smooth(0, 200, e); }
  override height(x: number, y: number, fp: number): number { return super.height(x, y, fp) + this.sand(x, y, fp); }
  protected override buried(x: number, y: number): boolean { return this.sand(x, y, 2) > 0.35; }
  override gap(x: number, y: number, z: number, fp: number): number { const a = super.gap(x, y, z, fp); if (a < 0) return a; const h = this.sand(x, y, fp); return h < 0.03 ? a : Math.min(a, z - super.height(x, y, fp) - h); }
  override stones(x: number, y: number): number { return super.stones(x, y) * smooth(0.25, 0.05, this.sand(x, y, 2)); }
  override clear(x: number, y: number, z: number): number { return super.clear(x, y, z - 45); }
  override look(x: number, y: number, z: number, steep: number, fp: number, o: Look): void {
    const h = this.sand(x, y, fp); super.look(x, y, z - h, steep, fp, o); const on = smooth(0.05, 0.5, h); if (on <= 0) return; const m = mottle(x, y, 90, fp, this.s.seed + 95); o.loose = 1 - on; o.put('sand', on); o.put('redRock', on * sat(0.42 + 0.1 * m)); o.mul = o.mul * (1 - on) + on; o.rough = o.rough * (1 - on) + 0.012 * on;
  }
}
