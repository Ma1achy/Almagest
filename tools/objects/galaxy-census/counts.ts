// The census against the sky: galaxies a square degree and magnitude in Hubble's F606W, beside the mass functions, rates and quiet shares it was fitted to.
// FIT=n lets the laws of small galaxies move, n rounds of Gauss and Newton over both together; without it, a table of the laws as they stand.
//   npx esbuild tools/objects/galaxy-census/counts.ts --bundle --platform=node --format=esm --outfile=/tmp/counts.mjs && node /tmp/counts.mjs
import measured from './measurements.json';
import { efficiency, forgetMeans, LAW } from '../../../src/universe/census/galaxy';
import { haloDensity } from '../../../src/universe/census/cosmos';
import { sampleSpace } from '../../../src/universe/census/population';
import { fieldCounts, HUBBLE } from '../../../src/universe/catalogue/counts';

type Law = Record<string, number>;
const law = LAW as unknown as Law, start = { ...law }, M = measured.massFunction.mass, ZS = measured.massFunction.all.map(r => r.z), MAGS = HUBBLE.map(h => h[0]);
const erf = (x: number) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; };
function model(change: Law) {
  Object.assign(law, start, change); forgetMeans();
  const rows = ZS.map(z => {
    const all = sampleSpace(z, 420, 7, z > 5 ? 9 : 10), blur = Math.hypot(0.1, 0.05 + 0.04 * Math.min(z, 5)), now = all[0]!.galaxy.t, n = M.map(() => [0, 0, 0]); let rate = 0;
    for (const { galaxy: g, weight: w } of all) {
      rate += w * g.sfr; const m = Math.log10(g.stars), quiet = 1 / (1 + Math.exp((Math.log10(g.sfr / g.stars) - Math.log10(0.2 / (now * 1e9))) / 0.05));
      M.forEach((c, i) => { const k = 0.5 * (erf((c + 0.1 - m) / blur / 1.4142) - erf((c - 0.1 - m) / blur / 1.4142)) / 0.2 * w; n[i]![0]! += k; n[i]![1]! += k * quiet; n[i]![2]! += k * (1 - quiet) * Math.log10(g.sfr); });
    }
    return { phi: n.map(x => Math.log10(x[0]! + 1e-12)), quiet: n.map(x => x[1]! / (x[0]! + 1e-20)), sfr: n.map(x => x[2]! / (x[0]! - x[1]! + 1e-20)), rate: Math.log10(rate) };
  });
  // Mean dust mass of a fifth of a decade either side of each stellar mass, as the stacks have it.
  const dust = measured.dust.rows.map(d => { const all = sampleSpace(d.z, 420, 7, 10); return measured.dust.mass.map(m => { let a = 0, b = 0; for (const { galaxy: g, weight: w } of all) if (Math.abs(Math.log10(g.stars) - m) < .2) { a += w * g.dust; b += w; } return Math.log10(a / b); }); });
  // The largest share of its infalling gas that any halo turns to stars, at each epoch: of haloes that there are, one or more a factor ten in mass in 100 Mpc cubed.
  const most = ZS.map(z => { let e = 0; for (let l = 9; l < 15 && haloDensity(l, z) > 1e-6; l += .1) e = Math.max(e, efficiency(10 ** l, z)); return e; });
  const counts = fieldCounts(0.59, MAGS); Object.assign(law, start); forgetMeans();
  return { rows, counts, dust, most };
}
const at = (row: number[], m: number) => { let i = 0; while (i < M.length - 2 && M[i + 1]! < m) i++; return row[i]! + (row[i + 1]! - row[i]!) * (m - M[i]!) / (M[i + 1]! - M[i]!); };
/** Misses in units of their errors; surveys differ by .1 dex, so no smaller error is believed. h70 to 67.7: masses +.029, numbers -.044 dex. */
function misses(q: ReturnType<typeof model>) {
  const out: [kind: string, miss: number][] = [], by = new Map(ZS.map((z, i) => [z, q.rows[i]!]));
  measured.massFunction.all.forEach((d, k) => (d.phi as (number | null)[]).forEach((p, i) => { if (p !== null) out.push(['mass', (at(q.rows[k]!.phi, M[i]! + .029) - p + .044) / Math.max(d.err[i]!, .1)]); }));
  for (const d of measured.quietShare.rows) (d.share as (number | null)[]).forEach((p, i) => { if (p !== null) out.push(['quiet', (at(by.get(d.z)!.quiet, measured.quietShare.mass[i]! + .029) - p) / Math.max(d.err[i]!, .03)]); });
  for (const d of measured.sequence.rows) d.sfr.forEach((p, i) => out.push(['sequence', (at(by.get(d.z)!.sfr, measured.sequence.mass[i]!) - p) / d.err[i]!]));
  measured.cosmicRate.z.forEach((z, i) => out.push(['rate', (by.get(z)!.rate - measured.cosmicRate.log[i]!) / measured.cosmicRate.err[i]!]));
  // The file gives no errors for the stacks: 0.15 dex is assumed.
  measured.dust.rows.forEach((d, k) => d.log.forEach((p, i) => { const q1 = q.dust[k]![i]!; if (Number.isFinite(q1)) out.push(['dust', (q1 - p) / .15]); }));
  HUBBLE.forEach(([, log, err], i) => out.push(['counts', (Math.log10(q.counts[i]!) - log) / err]));
  return out;
}
const soft = (x: number) => { const c = Math.max(-8, Math.min(8, x)); return Math.sign(c) * Math.sqrt(2 * (Math.sqrt(1 + c * c) - 1)); };
function tell(name: string, q: ReturnType<typeof model>) {
  const all = misses(q), kinds = [...new Set(all.map(r => r[0]))];
  console.log(name, kinds.map(k => { const r = all.filter(x => x[0] === k); return `${k} ${Math.sqrt(r.reduce((s, x) => s + x[1] ** 2, 0) / r.length).toFixed(2)}`; }).join('  '), '| over Hubble', HUBBLE.map(([m, log], i) => `${m}: ${(q.counts[i]! / 10 ** log).toFixed(2)}`).join('  '), '| largest share made into stars', Math.max(...q.most).toFixed(2));
}
function masses(q: ReturnType<typeof model>) { measured.dust.rows.forEach((d, k) => console.log('  z', d.z, 'dust, dex off', d.log.map((p, i) => (q.dust[k]![i]! - p).toFixed(2)).join(' '))); measured.massFunction.all.forEach((d, k) => console.log('  z', d.z, 'dex off, by mass', (d.phi as (number | null)[]).map((p, i) => p === null ? '-' : (at(q.rows[k]!.phi, M[i]! + .029) - p + .044).toFixed(2)).join(' '))); }

const first = model({}); tell('as it stands ', first); masses(first);
for (const [k, v] of Object.entries(JSON.parse(process.env.TRY ?? '{}') as Record<string, Law>)) { const q = model(v); tell(k, q); masses(q); }
const FIT = Number(process.env.FIT ?? 0);
if (FIT) {
  // name: weak pull towards where it stands, and the range searched. The ranges are those of the first fit (fit.py) and no measurement; one that is reached is told.
  // What bounds a law is data: dust by the stacks of Casey and others 2026, early star formation by the masses at z = 6 and 8 and by a halo's own gas, of which no
  // more than all becomes stars. The fast swings are held: their measure, the spread of star formation at one mass, is no term here.
  const free: Record<string, [number, number, number]> = { m1: [.3, 10.5, 12.2], m1z: [.8, -3, 4], m1y: [.8, -4, 4], e0: [.3, .03, 2.5], ez: [.5, -1, 2], b0: [.6, .3, 4], bz: [1, -5, 4], by: [1, -5, 5], early: [.3, 0, 3], c0: [.4, 0, 2], cz: [.6, -2, 2], dustScale: [.3, .02, 10] };
  const names = Object.keys(free), was = names.map(n => start[n]!); let x = [...was];
  const full = (v: number[]) => { const q = model(Object.fromEntries(names.map((n, i) => [n, v[i]!]))); return [...misses(q).map(r => soft(r[1])), ...q.most.map(e => Math.max(0, e - 1) * 20), ...v.map((a, i) => (a - was[i]!) / free[names[i]!]![0] * .7)]; }, cost = (r: number[]) => r.reduce((s, a) => s + a * a, 0);
  let r0 = full(x), damp = .1;
  for (let round = 0; round < FIT; round++) {
    const h = names.map(n => .15 * free[n]![0]), J = names.map((_, i) => { const r = full(x.map((a, j) => a + (j === i ? h[i]! : 0))); return r.map((a, k) => (a - r0[k]!) / h[i]!); });
    for (let tries = 0; tries < 5; tries++) {
      const n = names.length, A = J.map((a, i) => [...J.map((b, j) => a.reduce((s, v, k) => s + v * b[k]!, 0) * (i === j ? 1 + damp : 1)), -a.reduce((s, v, k) => s + v * r0[k]!, 0)]);
      for (let i = 0; i < n; i++) { let p = i; for (let k = i; k < n; k++) if (Math.abs(A[k]![i]!) > Math.abs(A[p]![i]!)) p = k; [A[i], A[p]] = [A[p]!, A[i]!]; for (let k = 0; k < n; k++) if (k !== i) { const f = A[k]![i]! / A[i]![i]!; for (let j = i; j <= n; j++) A[k]![j]! -= f * A[i]![j]!; } }
      const next = x.map((a, i) => Math.max(free[names[i]!]![1], Math.min(free[names[i]!]![2], a + A[i]![n]! / A[i]![i]!))), r = full(next);
      if (cost(r) < cost(r0)) { const gain = cost(r0) - cost(r); x = next; r0 = r; damp /= 4; console.log('round', round, 'cost', cost(r).toFixed(1)); if (gain < .3) round = FIT; break; } damp *= 5;
    }
  }
  const best = Object.fromEntries(names.map((n, i) => [n, Number(x[i]!.toFixed(4))])), q = model(best); console.log(JSON.stringify(best), 'at an end of its range:', names.filter((n, i) => x[i]! <= free[n]![1] + 1e-6 || x[i]! >= free[n]![2] - 1e-6).join(' ') || 'none'); tell('fitted ', q); masses(q);
}
