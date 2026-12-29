import { expect, it } from 'vitest';
import { FPS, bred } from '../../../src/fauna/cast/cast';
import { GROUPS } from '../../../src/fauna/cast/groups';
import { BRED } from '../../../src/fauna/cast/bred';
import { bredKey } from '../../../src/fauna/cast/cast';
import old from './bred-groups.old.json';

/** The tables that the generator's maker wrote beside each sheet: where the name of each stood, pixels of 2400, and what it weighs. Where an animal stands depends on the length of all before it. */
const kilos = (say: string) => { const m = /([\d.]+) (kg|g)$/.exec(say); return m && Number(m[1]) / (m[2] === 'g' ? 1000 : 1); };
it.each(Object.entries(old))('%s stands as on the old sheet', (name, was) => {
  const now = [1, 2].flatMap(r => GROUPS[`${name}-${r}`]!.who); expect(now.length).toBe(was.length);
  now.forEach((w, i) => {
    const [x, say] = was[i] as [number, string], kg = kilos(say); expect(Math.abs(w.label - x), `${say}: ${w.label}, then ${x}`).toBeLessThan(3);
    if (kg) { const k = BRED[bredKey(w.a)]!.kg; expect(Math.abs(k / kg - 1), `${say}: ${k} kg`).toBeLessThan(0.06); }
  });
});
it('has the twelve walkers, two files of six', () => { const g = GROUPS['walk-line']!; expect(g.who.length).toBe(12); expect(new Set(g.who.map(w => w.a.go!.y)).size).toBe(2); });
it('a walker of the line moves as its maker moves it', () => {
  const { film, ...a } = GROUPS['walk-line']!.who[0]!.a, g = bred({ ...a, film }, { fine: 3 }), F = g.film!; expect(F.frames).toBe(Math.round(film! * FPS));
  for (const s of [0.3, 0.8]) {
    const i = Math.round(s * F.frames), now = bred({ ...a, t: i / FPS }, { fine: 3 }), M = g.scene.mesh[0]!, Q = now.scene.mesh[0]!; let far = 0, all = 0, long = 0; expect(Q.nv).toBe(M.nv);
    for (let v = 0; v < M.nv; v += 7) {
      const p = [0, 1, 2].map(k => M.p.a[3 * v + k]!), o = [0, 0, 0]; let sum = 0;
      for (let j = 0; j < 4; j++) {
        const b = M.hold[8 * v + 2 * j]!, w = M.hold[8 * v + 2 * j + 1]!; if (!w) continue; sum += w; const f = 12 * b, c = 12 * (i * F.bones + b), d = p.map((x, k) => x - F.at[f + k]!), l = [1, 2, 3].map(x => d.reduce((q, y, k) => q + y * F.at[f + 3 * x + k]!, 0));
        for (let k = 0; k < 3; k++) o[k]! += w * (F.at[c + k]! + l.reduce((q, y, x) => q + y * F.at[c + 3 * (x + 1) + k]!, 0));
      }
      const e = Math.hypot(...o.map((x, k) => x / sum - Q.p.a[3 * v + k]!)); far = Math.max(far, e); all += e; long = Math.max(long, Math.hypot(p[2]!, p[0]! - M.p.a[0]!));
    }
    expect(all / (M.nv / 7) / long).toBeLessThan(0.004); expect(far / long).toBeLessThan(0.05);
  }
}, 300_000);
