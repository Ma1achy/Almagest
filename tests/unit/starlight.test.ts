// Starlight on dust (engine/volume/starlight.ts): the scene's light is counted once,
// its absorbed power never sees the displayed bands, and the numbers shared
// between the host and the shaders agree.
import { expect, it } from 'vitest';
import { SFE_DIM, SF_DIM, SF_LAYERS, SF_WORDS, STARLIGHT_FILL_WGSL, STARLIGHT_PASS_WGSL, eyeRows, starlightBudget } from '../../src/engine/volume/starlight';
import { SF_HEAT_K, SF_POP_GROUP, mappedStars } from '../../src/engine/volume/stellar-heat';
import { findScenario, withGenerator } from '../../src/makers/galaxy/presets';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { clusterPrims } from '../../src/engine/volume/cluster';
import { GAS_PARAM_VEC4 } from '../../src/makers/galaxy/physics/dust/gas-maps';
import { grainOptics } from '../../src/makers/galaxy/physics/dust/grain';
import { RED_GLOW, compileBandLut, observedFluxScale } from '../../src/makers/galaxy/spectra';
import { DIR_AXES, dustIrTable } from '../../src/engine/volume/dust-ir';
import { makeDefaultObs } from '../../src/session/defaults';

const list = (src: string, name: string) => src.match(new RegExp(`${name}\\b[^=]*= [^(]*\\(([^)]*)\\)`))![1]!.split(',').map(v => parseFloat(v));

it('shares its numbers between the host and the shaders', () => {
  expect(list(STARLIGHT_PASS_WGSL, 'const SF_DIM')).toEqual([...SF_DIM]);
  expect(list(STARLIGHT_PASS_WGSL, 'const SFE_DIM')).toEqual([...SFE_DIM]);
  expect(list(STARLIGHT_PASS_WGSL, 'const SF_POP_GROUP')).toEqual([...SF_POP_GROUP]);
  expect(Number(STARLIGHT_PASS_WGSL.match(/const SF_LAYERS: u32 = (\d+)u/)![1])).toBe(SF_LAYERS);
  expect(Number(STARLIGHT_PASS_WGSL.match(/const SF_WORDS: u32 = (\d+)u/)![1])).toBe(SF_WORDS);
  expect(Number(STARLIGHT_FILL_WGSL.match(/const GAS_PARAM_ROWS: u32 = (\d+)u/)![1])).toBe(GAS_PARAM_VEC4);
  const k = list(STARLIGHT_FILL_WGSL, 'const SF_K'), albedo = list(STARLIGHT_FILL_WGSL, 'const SF_ALBEDO');
  // Each opacity's albedo is the grain model's where the dust has that opacity.
  k.forEach((x, i) => {
    let lo = .09, hi = 4;
    for (let n = 0; n < 60; n++) { const m = Math.sqrt(lo * hi); if (grainOptics(m).k > x) lo = m; else hi = m; }
    expect(Math.abs(grainOptics(lo).albedo - albedo[i]!), `k = ${x}`).toBeLessThan(.03);
  });
});

it('counts the light of the catalogue once', () => {
  // Regions with maps are in no packet: their stars are handed in, all of them and once.
  const m = generateProceduralSplats(withGenerator(findScenario('milky_way')!.params, 'measured')), mapped = mappedStars(m.structureCtx);
  const sum = (x: readonly number[]) => x.reduce((t, l) => t + l, 0), without = starlightBudget(m.splats, m.count, 1), all = starlightBudget(m.splats, m.count, 1, [mapped]);
  expect(mapped.length).toBeGreaterThan(100); expect(without.regions.size).toBe(0);
  expect(all.total / (sum(all.bol[0]!) + all.compact[0]!)).toBeCloseTo(1, 10);
  const stars = sum(mapped.map(c => c.light1e6LsunR)), had = m.structureCtx.gas!.ionised!.mappedStars;
  expect(stars / had).toBeCloseTo(1, 10); expect(all.total).toBeGreaterThan(without.total + stars);
  // A galaxy whose regions are packets still.
  const g = generateProceduralSplats({ ...withGenerator(findScenario('milky_way')!.params, 'measured'), enableStarClusters: false });
  expect(g.structureCtx.hii).toBeUndefined();
  const b = starlightBudget(g.splats, g.count, 1);
  const regions = [...b.regions.values()].reduce((t, r) => t + r.bol, 0);
  expect(regions).toBeCloseTo(b.compact[0]!, 0);
  expect([...b.regions.values()].reduce((t, r) => t + r.heat, 0) / b.compactHeat[0]!.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 5);
  expect(b.total / (b.bol[0]!.reduce((x, y) => x + y, 0) + b.compact[0]!)).toBeCloseTo(1, 10);
  // Every region with light has its prim, which draws its own glow.
  const rows = new Set(clusterPrims(g.splats, g.count).map(q => q.params![1]));
  for (const [row, r] of b.regions) if (r.bol > 0) expect(rows.has(row)).toBe(true);
  // Absorption per unit depth stays below the largest the grains have.
  const most = Math.max(...[.0912, .1, .15, .2175, .3].map(l => { const o = grainOptics(l); return o.k * (1 - o.albedo); }));
  b.heat.forEach((h, i) => {
    const light = b.bol[0]!.reduce((t, l, p) => t + (SF_POP_GROUP[p] === i ? l : 0), 0);
    expect(h.length).toBe(SF_HEAT_K.length);
    expect(h.reduce((x, y) => x + y, 0)).toBeLessThan(light * most);
  });
});

it('puts the axis of the table through an eye in the disc and through the galaxy for one outside', () => {
  const inside = eyeRows([-1.7, 0, .004]), outside = eyeRows([3, 9, 20]);
  expect([...inside.slice(0, 2)].map(x => +x.toFixed(4))).toEqual([-1.7, 0]);
  expect([...inside.slice(4, 6)].map(x => x + 0)).toEqual([1, 0]);
  expect(inside[3]).toBeGreaterThan(8.4 + 1.6);
  expect([...outside.slice(0, 2)]).toEqual([0, 0]);
  for (const r of [inside, outside]) expect(r.length).toBe(12);
  expect([...outside.slice(8, 11)]).toEqual([3, 9, 20]);
});

it('gives a few per cent of the absorbed light back in the red', () => {
  const g = generateProceduralSplats(withGenerator(findScenario('milky_way')!.params, 'measured')), b = starlightBudget(g.splats, g.count, 1);
  const sum = (x: number[]) => x.reduce((a, c) => a + c, 0);
  b.glow.forEach((x, i) => x.forEach((v, j) => expect(v).toBeLessThanOrEqual(b.heat[i]![j]! * RED_GLOW.yield * RED_GLOW.below / RED_GLOW.um)));
  // Of all the energy dust gives out: .5 and 1.8 % (Chellew+2022, north and south), 3 % (Gordon+1998).
  const share = sum(b.glow.map(sum)) / sum(b.heat.map(sum));
  console.log('red glow over absorbed power', b.glow.map((x, i) => sum(x) / sum(b.heat[i]!)), share);
  expect(share).toBeGreaterThan(.01);
  expect(share).toBeLessThan(.03);
});

it('puts the red glow in the red filter alone', () => {
  const glow = (um: [number, number, number]) => {
    const obs = { ...makeDefaultObs(), surveyPreset: 'custom_lambda' as const, bandWavelengthsUm: um };
    return [...dustIrTable(compileBandLut(obs).lut).slice(4 * (DIR_AXES + 6), 4 * (DIR_AXES + 6) + 3)].map(v => v / observedFluxScale(obs.distanceMpc, obs.redshiftZ));
  };
  const [red, green, blue] = glow([.644, .55, .44]), [deep, far] = glow([.9, 100, .3]);
  expect(green! / red!).toBeLessThan(.6);
  expect(blue! / red!).toBeLessThan(.05);
  expect(deep! / red!).toBeLessThan(.3);
  expect(far).toBeLessThan(1e-6 * red!);
});
