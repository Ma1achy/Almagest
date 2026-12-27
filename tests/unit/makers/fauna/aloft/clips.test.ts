import { expect, it } from 'vitest';
import { aloftOn } from '../../../../../src/makers/fauna/aloft/index';
import { CLIPS, inClip } from '../../../../../src/makers/fauna/aloft/picture';
import { airClip } from '../../../../../src/makers/fauna/aloft/scenes';
import { FPS } from '../../../../../src/makers/fauna/cast/index';

/** The clips of the life in the clouds: a body carried by its bones lies where its makers put it at that moment, over its length. Most ends of a net's three hundred cords have a bone, for a corner can name 256. */
const FAR: Readonly<Record<string, number>> = { glimnet: 0.12 };
it.each(Object.keys(CLIPS))('%s moves as its makers move it', clip => {
  const all = inClip(clip), seen = new Set<string>(); expect(all.some(a => a.moves)).toBe(true);
  all.forEach((a, n) => {
    if (!a.moves || seen.has(a.body.kind)) return; seen.add(a.body.kind);
    const g = aloftOn({ ...a.body, film: { clip, n } }, 3), F = g.film!, M = g.scene.mesh[0]!; expect(F.frames).toBe(Math.round(CLIPS[clip]!.secs * FPS));
    for (const share of [0.3, 0.9]) {
      const i = Math.round(share * (F.frames - 1)), b = inClip(clip, i / FPS)[n]!, Q = aloftOn(b.body, 3).scene.mesh[0]!; expect(Q.nv).toBe(M.nv); let far = 0, sum = 0, long = 0, count = 0;
      for (let v = 0; v < M.nv; v += 5) {
        const p = [0, 1, 2].map(k => M.p.a[3 * v + k]!), o = [0, 0, 0]; let whole = 0;
        for (let j = 0; j < 4; j++) {
          const bone = M.hold[8 * v + 2 * j]!, w = M.hold[8 * v + 2 * j + 1]!; if (!w) continue; whole += w; const f = 12 * bone, c = 12 * (i * F.bones + bone), l = [1, 2, 3].map(x => p.reduce((q, y, k) => q + (y - F.at[f + k]!) * F.at[f + 3 * x + k]!, 0));
          for (let k = 0; k < 3; k++) o[k]! += w * (F.at[c + k]! + l.reduce((q, y, x) => q + y * F.at[c + 3 * (x + 1) + k]!, 0));
        }
        const q = [0, 1, 2].map(k => Q.p.a[3 * v + k]!), world = [0, 1, 2].map(k => b.at[k]! + b.size * (b.axes[0][k]! * q[0]! + b.axes[1][k]! * q[1]! + b.axes[2][k]! * q[2]!) - a.at[k]!), is = a.axes.map(e => (e[0] * world[0]! + e[1] * world[1]! + e[2] * world[2]!) / a.size);
        const e = Math.hypot(...is.map((x, k) => x - o[k]! / whole)); far = Math.max(far, e); sum += e; count++; long = Math.max(long, Math.hypot(...p));
      }
      expect(sum / count / long, `${a.body.kind} in the mean`).toBeLessThan(0.004); expect(far / long, `${a.body.kind} at most`).toBeLessThan(FAR[a.body.kind] ?? 0.04);
    }
  });
}, 300_000);
it.each([['swim', 500, 4], ['sail', 260, 54]] as const)('the crowd of %s moves too, by few bodies, each straight ahead', (clip, many, bodies) => {
  const S = CLIPS[clip]!.secs, a = inClip(clip), last = inClip(clip, S), items = airClip(clip).items, crowd = a.flatMap((x, i) => x.moves ? [] : [i]);
  expect(crowd.length).toBe(many); expect(new Set(crowd.map(i => JSON.stringify(items[i]!.data.form.being))).size).toBe(bodies);
  for (const u of [0.25, 0.5, 0.75]) { const at = inClip(clip, u * S); for (const i of crowd) for (let k = 0; k < 3; k++) expect(Math.abs(a[i]!.at[k]! + u * (last[i]!.at[k]! - a[i]!.at[k]!) - at[i]!.at[k]!)).toBeLessThan(0.01); }
  for (const i of crowd) expect(items[i]!.data.form.being.aloft!.film).toEqual({ clip });
});
