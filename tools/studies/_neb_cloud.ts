// The clouds regions are gathered into against the engine's own cloud law and the catalogue's: by radius.
import { scene } from '../nebular/craft/region';
import { cloudCatalogue, cloudSigma } from '../../src/makers/galaxy/physics/gas/clouds';
import { verticalAt } from '../../src/makers/galaxy/physics/gas/vertical';
const s = scene() as any, k = s.gas.kpcPerUnit, q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.floor(p * a.length)] ?? NaN, t = (a: number[]) => [.16, .5, .84].map(p => q(a, p).toFixed(0)).join('/');
const g = s.clusters.filter((c: any) => c.gather).map((c: any) => ({ ...c.gather, r: Math.hypot(c.gather.at[0], c.gather.at[1]) * k })), cat = cloudCatalogue(s.gas, 1000, s.seed);
for (const [a, b] of [[0, 3], [3, 5], [5, 7], [7, 9], [9, 12], [12, 20]] as const) {
  const m = g.filter((x: any) => x.r >= a && x.r < b), c = cat.filter(x => x.r >= a && x.r < b), v = verticalAt(s.gas.tables.vertical, (a + b) / 2);
  console.log(`r ${a}-${b}`, 'regions\' clouds', m.length, 'column', t(m.map((x: any) => x.column)), 'R', t(m.map((x: any) => x.radius)), 'lg M', (Math.log10(q(m.map((x: any) => x.mass), .5))).toFixed(1), '| catalogue', c.length, 'column', t(c.map(x => x.sigma)), 'R', t(c.map(x => x.radius)), 'lg M', Math.log10(q(c.map(x => x.mass), .5)).toFixed(1), '| law arm, between', cloudSigma(v.pMid, 1).toFixed(0), cloudSigma(v.pMid, 0).toFixed(0));
}
