// Hydrogen's own colour behind dust: SH95 line by line through the CIE curves, beside the renderer's three bands. Then O III against computed balances.
import fs from 'node:fs';
import { caseBEmissivity, lineRestUm } from '../../src/makers/galaxy/physics/gas/lines';
import { observer, HALPHA_GAIN } from '../../src/makers/galaxy/physics/cones';
import { attenuationKLambda } from '../../src/makers/galaxy/spectra';
import { denseO3, gridLogU, nebularLines } from '../../src/makers/galaxy/physics/gas/nebula';
import { scene } from '../nebular/craft/region';
const M = [[3.2406, -1.5372, -.4986], [-.9689, 1.8758, .0415], [.0557, -.2040, 1.0570]];
const show = (v: number[]) => { const t = Math.max(...v.map(Math.abs)); return v.map(x => (x / t).toFixed(2)).join(':'); };
const lines = (['Ha', 'Hb', 'Hg', 'Hd'] as const).map(l => ({ l, um: lineRestUm(l), e: caseBEmissivity(l, 8000, 100) / caseBEmissivity('Hb', 8000, 100) }));
console.log(lines.map(l => `${l.l} ${l.um} ${l.e.toFixed(3)}`).join('  '));
const s = scene() as any, col = s.colour as number[];
for (const A of [0, .5, 1, 2, 4]) {
  const at = (gain: number) => { const x = [0, 0, 0]; for (const l of lines) observer(1000 * l.um).forEach((c, i) => { x[i]! += c * l.e * (l.l === 'Ha' ? gain : 1) * 10 ** (-.4 * A * attenuationKLambda(l.um)); }); return M.map(r => r.reduce((t, w, i) => t + w * x[i]!, 0)); };
  const V = attenuationKLambda(.55), band = [0, 1, 2].map(b => col[4 + b]! * Math.exp(-A / 1.0857 * s.grain[b]!.k / (s.kV ?? 1)));
  console.log('A_V', A, V.toFixed(2), 'eye', show(at(1)), ' eye, H alpha x' + HALPHA_GAIN, show(at(HALPHA_GAIN)), ' renderer group', show(s.toRgb(band)));
}
console.log('grain', s.grain.map((g: any) => g.k), 'raw toRgb of unit bands', [0, 1, 2].map(i => s.toRgb([0, 1, 2].map(j => +(i === j))).map((x: number) => x.toFixed(3)).join(' ')));
// Mean light per atom between r0 and R of an even shell = the same measure for the balances and for the grid.
const c = 2.99792458e10, a = 2.585e-13, pc = 3.0857e18;
for (const z of JSON.parse(fs.readFileSync(process.env.ZONES!, 'utf8'))) {
  if (z.kind !== 'hii') continue;
  const r0 = z.r0 * pc, u0 = 10 ** z.logQ / (4 * Math.PI * r0 * r0 * z.n * c), X3 = 1 + 3 * u0 * c / (a * z.n * r0), X = Math.cbrt(X3), mean = u0 * 3 * (X3 * (X - 1) - (X3 * X - 1) / 4) / (X3 - 1) ** 2;
  const U = gridLogU(Math.log10(mean / 2.25)), g = [.5, 1, 2, 3, 4].map(t => { const l = nebularLines({ q: 1, log10U: U, oh: 8.69, ageYr: 1e6 * t, neCm3: z.n, starK: z.Tstar } as any); return (l.OIII5007 / l.Ha).toFixed(2); });
  console.log(z.Tstar, 'n', z.n, 'U0', Math.log10(u0).toFixed(2), z.logU, 'grid U', U.toFixed(2), 'dense', denseO3(z.n, z.Tstar).toFixed(2), 'balance', (z.totals.O3_5007 / 2.87).toFixed(2), 'grid at .5 1 2 3 4 Myr', g.join(' '));
}
