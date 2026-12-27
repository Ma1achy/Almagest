import { expect, it } from 'vitest';
import { FPS, grown } from '../../../../../../src/makers/fauna/cast/index';
import { castItems } from '../../../../../../src/makers/fauna/cast/scenes';
import type { InCast } from '../../../../../../src/makers/fauna/cast/index';

/** A body carried by its bones, beside the same body made anew for that moment, as the old clips had it (cast.rs, `stands` and `dress` for every picture). Bare nets: their points are the same ones. */
it.each(['run', 'glide', 'walk', 'herd', 'nest-film'])('%s moves as the makers move it', file => {
  const cast = castItems(file).map(i => i.being.cast!).find(c => c.film)!; expect(cast, file).toBeDefined(); const g = grown(cast, { px: 1 }), film = g.film!; expect(film.frames).toBe(Math.round(cast.film! * FPS));
  for (const share of [0.3, 0.8]) {
    const i = Math.round(share * film.frames), { film: _, ...still } = cast as InCast, now = grown({ ...still, t: i / FPS }, { px: 1 }); let worst = 0, all = 0, n = 0, long = 0;
    const cos = g.m[0]!, sin = g.m[4]!, way = [now.m[3]! - g.m[3]!, now.m[7]! - g.m[7]!, now.m[11]! - g.m[11]!], shift = g.seen ? [0, 0, 0] : [cos * way[0]! + sin * way[1]!, cos * way[1]! - sin * way[0]!, way[2]!];
    g.scene.mesh.slice(0, 4).forEach((M, q) => {
      const N = now.scene.mesh[q]!; expect(N.nv).toBe(M.nv); let lo = 1e9, hi = -1e9;
      for (let v = 0; v < M.nv; v += 7) {
        const p = [0, 1, 2].map(k => M.p.a[3 * v + k]!), o = [0, 0, 0]; lo = Math.min(lo, p[0]!); hi = Math.max(hi, p[0]!);
        for (let j = 0; j < 4; j++) {
          const b = M.hold[8 * v + 2 * j]!, w = M.hold[8 * v + 2 * j + 1]!; if (!w) continue; const a = 12 * b, c = 12 * (i * film.bones + b), F = film.at, d = [0, 1, 2].map(k => p[k]! - F[a + k]!), l = [1, 2, 3].map(x => d.reduce((s, y, k) => s + y * F[a + 3 * x + k]!, 0));
          for (let k = 0; k < 3; k++) o[k]! += w * (F[c + k]! + l[0]! * F[c + 3 + k]! + l[1]! * F[c + 6 + k]! + l[2]! * F[c + 9 + k]!);
        }
        const e = Math.hypot(...o.map((x, k) => x - shift[k]! - N.p.a[3 * v + k]!)); worst = Math.max(worst, e); all += e; n++;
      }
      long = Math.max(long, hi - lo);
    });
    const told = `${file} at ${(i / FPS).toFixed(2)} s: ${(1000 * all / n / long).toFixed(2)} thousandths of its length off in the middle, ${(1000 * worst / long).toFixed(1)} at most`; expect(all / n / long, told).toBeLessThan(2e-3); expect(worst / long, told).toBeLessThan(0.03);
  }
}, 600_000);
