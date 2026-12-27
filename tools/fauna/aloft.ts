/** Grows every kind of the air, seeds 0 to 6, and the hosts of guests; writes src/makers/fauna/aloft/sizes.ts: node tools/fauna/run.mjs tools/fauna/aloft.ts. What is known is kept; it stops by itself after eight minutes. */
import { readFileSync, writeFileSync } from 'node:fs';
import { aloft, aloftSize } from '../../src/makers/fauna/aloft/index';
import { KINDS } from '../../src/makers/fauna/aloft/kinds.ts';
import { inPicture } from '../../src/makers/fauna/aloft/scenes';
import { ALOFT, SEATS } from '../../src/makers/fauna/aloft/sizes';
import { castCore, type Seat } from '../../src/makers/fauna/cast/index';
import type { Size } from '../../src/makers/fauna/cast/sizes';
import { PICTURES } from '../../src/makers/fauna/aloft/pictures.ts';

const file = 'src/makers/fauna/aloft/sizes.ts', all: Record<string, Size> = { ...ALOFT }, seats: Record<string, { long: number; at: string }> = { ...SEATS }, t0 = Date.now(), r = (v: number) => Math.round(v * 1e3) / 1e3, late = () => Date.now() - t0 > 480e3;
const write = () => { const s = readFileSync(file, 'utf8'); writeFileSync(file, s.replace(/(export const ALOFT.*?= ).*?;\n/s, (_, a: string) => `${a}${JSON.stringify(all).replaceAll('},', '},\n  ')};\n`).replace(/(export const SEATS.*?= ).*?;\n(?=export)/s, (_, a: string) => `${a}${JSON.stringify(seats).replaceAll('},', '},\n  ')};\n`)); };
for (const name of Object.keys(PICTURES)) for (const h of inPicture(name)) h.guests?.forEach((g, q) => {
  const key = `${h.key} ${q}`; if (seats[key] || late()) return;
  const z = aloftSize(h.body), scene = aloft(h.body, 1), of = Object.keys(KINDS[h.body.kind]!.skins).indexOf(g.skin), at: Seat[] = castCore.ask(c => { const n = c.seats(of, g.n, g.seed, g.lo, g.hi), f = new Float32Array(c.memory.buffer, c.at(), n).slice(); return Array.from({ length: n / 6 }, (_, i) => f.slice(6 * i, 6 * i + 6)); });
  void scene; const long = z * Math.max(...at.map(s => Math.hypot(s[0]!, s[1]!, s[2]!))) * 1.001, b = new Int16Array(6 * at.length); at.forEach((s, i) => { const l = Math.hypot(s[3]!, s[4]!, s[5]!) || 1; for (let k = 0; k < 3; k++) { b[6 * i + k] = Math.round(32767 * z * s[k]! / long); b[6 * i + 3 + k] = Math.round(32767 * s[3 + k]! / l); } });
  seats[key] = { long: r(long), at: Buffer.from(b.buffer).toString('base64') }; console.log(key, at.length); write();
});
for (const kind of Object.keys(KINDS)) for (let seed = 0; seed <= 6; seed++) {
  if (all[`${kind} ${seed}`] || late()) continue; const t = Date.now();
  try { const S = aloft({ kind, seed }, 1), m = S.mesh[0]!, lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; for (let i = 0; i < m.nv; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, m.p.a[3 * i + k]!); hi[k] = Math.max(hi[k]!, m.p.a[3 * i + k]!); }
    const pad = 0.1 * Math.max(...hi.map((v, k) => v - lo[k]!)); all[`${kind} ${seed}`] = { lo: lo.map(v => r(v - pad)) as never, hi: hi.map(v => r(v + pad)) as never, px: 1, triangles: m.nt, mean: [0.3, 0.24, 0.18], kg: 0 }; console.log(kind, seed, m.nt, `${Date.now() - t} ms`); write();
  } catch (e) { console.log(kind, seed, String(e).slice(0, 200)); }
}
