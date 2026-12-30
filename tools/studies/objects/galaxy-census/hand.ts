import { readFileSync } from 'node:fs';
import { drawnParams } from '../../../../src/makers/cosmos/galaxy/catalogue/census-drawn';
import { colour, galaxy } from '../../../../src/universe/census/galaxy';
import { pathOf } from '../../../../src/universe/census/population';
import { addLight, BAND_COUNT } from '../../../../src/universe/census/starlight';
import { stellarBudget } from '../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { f16BitsToF32, makeGalaxyPopulation } from '../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { CameraStarfieldRefiner } from '../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { metaArchetype, metaComponent, STELLAR_POINT_FLOATS as W, GalacticComponent, Word } from '../../../../src/makers/cosmos/galaxy/types';

const list = JSON.parse(readFileSync(new URL('eight.json', import.meta.url), 'utf8')) as { what: string; hi: number; lo: number; halo: number; z: number; t: number; infall: number | null }[];
const f = (x: number, d = 2) => x.toFixed(d), only = process.argv.slice(2).filter(a => !a.includes('/'));
console.log('name | light r 1e9 rec/drawn | mass 1e10 rec/drawn | g-r bare rec/drawn | log age drawn (light) | young share <30 Myr rec/drawn | dust 1e6 rec/drawn | tau 0.5,1,2 Rd drawn | gas 1e9 rec/drawn | light by part');
for (const q of list) {
  if (only.length && !only.includes(q.what)) continue;
  const name = { hi: q.hi, lo: q.lo }, g = galaxy({ name, path: pathOf(name, q.halo, q.z), t: q.t, infall: q.infall ?? undefined }), p = drawnParams(g);
  const s = makeGalaxyPopulation(p);
  const { baseStars, baseCount } = new CameraStarfieldRefiner().setModel(q.what, s.structureCtx, s.resolvedStarLum1e6LsunR);
  const words = new Uint32Array(baseStars.buffer, baseStars.byteOffset, baseStars.length);
  const part: Record<string, number> = {}, sum = new Float64Array(BAND_COUNT), one = new Float64Array(BAND_COUNT);
  let L = 0, A = 0, young = 0;
  for (let i = 0; i < baseCount; i++) {
    const o = i * W, a = baseStars[o + Word.log_amp]!; if (a < -16) continue;
    const l = a > 20 ? a : Math.log1p(Math.exp(a)), m = words[o + Word.meta]!, w = words[o + Word.spec01]!;
    const arch = metaArchetype(m);
    const age = f16BitsToF32(w & 0xffff), z = f16BitsToF32(w >>> 16);
    if (age < 5.9) continue;
    const k = Object.keys(GalacticComponent).find(c => (GalacticComponent as Record<string, unknown>)[c] === metaComponent(m)) + '/' + arch;
    part[k] = (part[k] ?? 0) + l; L += l; A += l * age; if (age < 7.5) young += l;
    one.fill(0); const y = 10 ** age; addLight(1, y * 0.97, y * 1.03, z, one);
    for (let b = 0; b < BAND_COUNT; b++) sum[b]! += l * one[b]! / one[4]!;
  }
  const gas = s.structureCtx.gas, rd = gas?.model.rd ?? 1;
  let dust = 0;
  if (gas) for (let r = 0.05; r < 12 * rd; r += 0.1 * rd) { let m = 0; for (let k = 0; k < 12; k++) m += gas.tauFaceOn(r, k * 0.5236) / 12; dust += m / (0.04524 / 0.0062) * 2 * Math.PI * r * 0.1 * rd * 1e6; }
  const tau = gas ? [0.5, 1, 2].map(x => { let m = 0; for (let k = 0; k < 12; k++) m += gas.tauFaceOn(x * rd, k * 0.5236) / 12; return f(m); }).join(' ') : '-';
  const ph = gas?.tables.profiles.masses;
  console.log([q.what.padEnd(11), f(g.light.r / 1e9, 1) + '/' + f(L / 1e3, 1), f(g.stars / 1e10) + '/' + f(stellarBudget(p).stellarMass / 1e10), f(colour(g, 'g', 'r', true)) + '/' + f(-2.5 * Math.log10(sum[3]! / sum[4]!)), f(A / L),
    f(g.byAge[4]! / g.light.r) + '/' + f(young / L), f(g.dust / 1e6, 1) + '/' + f(dust / 1e6, 1), tau, f((g.hi + g.h2) / 1e9, 1) + '/' + (ph ? f((ph.mHI + ph.mH2) / 1e9, 1) : 0),
    Object.entries(part).map(([k, v]) => k + ' ' + f(v / L)).join(' ')].join(' | '));
}
