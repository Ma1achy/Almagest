// Starlight on dust (volume/starlight.ts): the scene's light is counted once,
// its absorbed power never sees the displayed bands, and the numbers shared
// between the host and the shaders agree.
import { expect, it } from 'vitest';
import { SFE_DIM, SF_DIM, SF_HEAT_K, SF_LAYERS, SF_POP_GROUP, SF_WORDS, STARLIGHT_FILL_WGSL, STARLIGHT_PASS_WGSL, eyeRows, starlightBudget } from '../../src/photometric/volume/starlight';
import { findScenario } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { clusterPrims } from '../../src/photometric/volume/cluster';
import { GAS_PARAM_VEC4 } from '../../src/photometric/physics/dust/gas-maps';
import { grainOptics } from '../../src/photometric/physics/dust/grain';

const list = (src: string, name: string) => src.match(new RegExp(`${name}\\b[^=]*= [^(]*\\(([^)]*)\\)`))![1]!.split(',').map(v => parseFloat(v));

it('shares its numbers between the host and the shaders', () => {
  expect(list(STARLIGHT_PASS_WGSL, 'const SF_DIM')).toEqual([...SF_DIM]);
  expect(list(STARLIGHT_PASS_WGSL, 'const SFE_DIM')).toEqual([...SFE_DIM]);
  expect(list(STARLIGHT_PASS_WGSL, 'const SF_POP_GROUP')).toEqual([...SF_POP_GROUP]);
  expect(Number(STARLIGHT_PASS_WGSL.match(/const SF_LAYERS: u32 = (\d+)u/)![1])).toBe(SF_LAYERS);
  expect(Number(STARLIGHT_PASS_WGSL.match(/const SF_WORDS: u32 = (\d+)u/)![1])).toBe(SF_WORDS);
  expect(Number(STARLIGHT_FILL_WGSL.match(/const SF_GAS_ROWS: u32 = (\d+)u/)![1])).toBe(GAS_PARAM_VEC4);
  const k = list(STARLIGHT_FILL_WGSL, 'const SF_K'), albedo = list(STARLIGHT_FILL_WGSL, 'const SF_ALBEDO');
  // Each opacity's albedo is the grain model's where the dust has that opacity.
  k.forEach((x, i) => {
    let lo = .09, hi = 4;
    for (let n = 0; n < 60; n++) { const m = Math.sqrt(lo * hi); if (grainOptics(m).k > x) lo = m; else hi = m; }
    expect(Math.abs(grainOptics(lo).albedo - albedo[i]!), `k = ${x}`).toBeLessThan(.03);
  });
});

it('counts the light of the catalogue once', () => {
  const g = generateProceduralSplats(findScenario('milky_way')!.params);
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
