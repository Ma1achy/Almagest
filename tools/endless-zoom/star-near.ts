/** Sun-like stars of the galaxy close to a direction seen from home: npx vite-node tools/endless-zoom/star-near.ts GALAXY REGION x y(px) W H fov nearest(pc) farthest(pc) half-angle(rad) */
import { readFileSync } from 'node:fs';
import { galaxy, type V3 } from '../objects/one-world/galaxy';
import { cellStars, ladder } from '../objects/one-world/ladder';
import { lookAt, norm, type Region } from '../objects/one-world/shots';
import { system } from '../objects/one-world/address';
const HERE: V3 = [1.4622566805003276, -0.706309622416897, -0.02692161409492662];
const [dir, i, x, y, W, H, fov, d0, d1, half] = process.argv.slice(2).filter(q => !q.endsWith('star-near.ts')) as string[], g = galaxy(4711), r = (JSON.parse(readFileSync(`${dir}/regions.json`, 'utf8')) as Region[])[+i!]!;
const L = lookAt(r.centre.map((c, k) => c - HERE[k]!) as V3, [0, 0, 1]), k = 2 * Math.tan(+fov! / 2) / +H!, u = (+x! - +W! / 2) * k, v = (+H! / 2 - +y!) * k, f = norm([0, 1, 2].map(q => L.fwd[q]! + u * L.right[q]! + v * L.up[q]!) as V3);
const out: [number, string][] = [];
ladder(g).forEach((R: any, n: number) => { if (R.M < 4 || R.M > 6) return; const seen = new Set<string>();
  for (let d = +d0! / g.pc; d < +d1! / g.pc; d += 0.4 * R.size) { const w = Math.ceil(d * +half! / R.size), m = HERE.map((e, q) => Math.floor((e + f[q]! * d) / R.size));
    for (let a = -w; a <= w; a++) for (let b = -w; b <= w; b++) for (let c = -w; c <= w; c++) { const key = [m[0]! + a, m[1]! + b, m[2]! + c].join('.'); if (seen.has(key)) continue; seen.add(key);
      for (const s of cellStars(g, n, m[0]! + a, m[1]! + b, m[2]! + c)) { const e = s.at.map((q: number, z: number) => q - HERE[z]!) as V3, D = Math.hypot(...e), t = Math.acos(Math.min(1, (e[0] * f[0] + e[1] * f[1] + e[2] * f[2]) / D));
        if (t < +half! && D * g.pc > +d0! && D * g.pc < +d1!) out.push([t, `${s.id} M ${s.M.toFixed(2)} T ${s.T.toFixed(0)} pc ${(D * g.pc).toFixed(1)} off ${t.toExponential(2)} rad, planets ${system(g, s).planets.map((p: any) => `${p.kind}@${p.orbit.a.toFixed(2)}`).join(' ')}`]); } } } });
out.sort((a, b) => a[0] - b[0]); for (const o of out.slice(0, 16)) console.log(o[1]);
