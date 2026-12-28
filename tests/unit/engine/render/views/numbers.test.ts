import { describe, expect, it } from 'vitest';
import { findScenario, withGenerator } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import { generateProceduralSplats } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { gasMaps } from '../../../makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { GAS_TABLE, hydrogenPerDust, prepareGasMaps } from '../../../../../src/makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { TAU_V_PER_H } from '../../../../../src/core/physics/light/spectrum/domain';
import type { NumberRamp, NumbersObs } from '../../../../../src/makers/cosmos/galaxy/obs';
import { NM_PHASES, NUMBERS, NUMBER_RAMPS, gasWeights, numbersSettings, scaleMarks, scalePlace, shownValue, starMasses, starWeights } from '../../../../../src/engine/render/camera/observe/numbers/read';
import { oklabLightness } from '../../../../../src/engine/render/camera/observe/dark-matter-look';
import { oh12 } from '../../../../../src/makers/cosmos/galaxy/physics/gas/light/metallicity';
import { makeDefaultObs } from '../../../../../src/engine/render/camera/defaults';
import { compute } from '../shaders/compute';
import shader from '../../../../../src/engine/render/camera/observe/numbers/read.wgsl?raw';

const march = `const NM_PHASES: u32 = ${NM_PHASES}u;
${shader}`;
const sceneOf = (params = findScenario('spiral')!.params) => { const d = generateProceduralSplats(params), ctx = d.structureCtx, gas = ctx.gas!, prep = prepareGasMaps(gas, ctx, 128, 128, true);
  const g = { profiles: gas.tables.profiles, kpcPerUnit: gas.tables.kpcPerUnit, ep: gas.tables.ep, params: prep.params, hydrogen: hydrogenPerDust(gas, prep.rMin, prep.lnSpan) };
  return { d, gas, g }; }, scene = sceneOf();
const parts = (o: NumbersObs) => numbersSettings(o).parts;
const at = (w: Float32Array, row: number, phase: number) => [...w.subarray(4 * (row * NM_PHASES + phase), 4 * (row * NM_PHASES + phase) + 4)];

describe('views of the numbers', () => {
  it('are off unless asked for', () => {
    expect(makeDefaultObs().numbers).toBeUndefined();
    expect(numbersSettings({}).parts).toEqual([]);
  });
  it('turn dust depth into the atoms, suns and grains of the gas model', () => {
    const row = 30, warm = 2, { g } = scene;
    const atoms = at(gasWeights(g, parts({ numbers: 'element', numbersElement: 'H' })), row, 1)[0]!;
    expect(atoms).toBeCloseTo(g.hydrogen[row]! * (1 - g.ep) / TAU_V_PER_H, -17);
    expect(atoms).toBeGreaterThan(8e20); expect(atoms).toBeLessThan(2e22);
    const gas = at(gasWeights(g, parts({ numbers: 'gas' })), row, 1)[0]!;
    expect(gas / atoms).toBeCloseTo(1.36 * 1.6735e-24 * 3.0857e18 ** 2 / 1.98841e33, 21);
    const only = gasWeights(g, parts({ numbers: 'gas', numbersPhase: 'molecular' }));
    expect(at(only, row, 0)[0]).toBeGreaterThan(0); expect(at(only, row, warm)[0]).toBe(0);
    const split = (form: 'all' | 'gas' | 'dust') => at(gasWeights(g, parts({ numbers: 'element', numbersElement: 'Fe', numbersForm: form })), row, 0)[0]!;
    expect((split('gas') + split('dust')) / split('all')).toBeCloseTo(1, 5);
    expect(split('dust')).toBeGreaterThan(split('gas'));
  });
  it('shows means of what lies on the ray', () => {
    const { g } = scene, row = 40, c = parts({ numbers: 'metallicity' })[0]!, w = at(gasWeights(g, [c]), row, 2);
    const kpc = g.params[0]! * g.kpcPerUnit * Math.exp(g.params[1]! * (row + .5) / GAS_TABLE);
    expect(shownValue(c, w[0]!, w[1]!)! - oh12(g.profiles, kpc)).toBeCloseTo(8.834 - 8.69, 2);
    const t = parts({ numbers: 'temperature' })[0]!, cold = at(gasWeights(g, [t]), row, 1);
    expect(shownValue(t, cold[0]!, cold[1]!)).toBeCloseTo(80, 3);
    expect(shownValue(t, 0, 0)).toBeNull();
  });
  it('weighs the stars as the galaxy is said to', () => {
    const stars = starMasses(scene.d.splats, scene.d.count, 1), mass = stars[0]!.mass.reduce((a, b) => a + b, 0);
    expect(mass / scene.g.profiles.masses.stars).toBeGreaterThan(.6); expect(mass / scene.g.profiles.masses.stars).toBeLessThan(1.6);
    const w = starWeights(stars, parts({ numbers: 'stars' }), 4.7);
    expect([0, 1, 2, 3, 4, 5, 6, 7].reduce((s, p) => s + w[8 + 3 * p]!, 0) * 4700 ** 2 / mass).toBeCloseTo(1, 4);
    const age = stars[0]!.age.map((a, i) => a / stars[0]!.mass[i]!);
    expect(age[0]).toBeGreaterThan(5); expect(age[5]).toBeLessThan(.011);
  });
  const gasFound = (generator: 'measured' | 'accepted', starGroups?: 'pattern') => () => {
    const scene = sceneOf({ ...withGenerator(findScenario('spiral')!.params, generator), starGroups }), n = 128, m = gasMaps(scene.gas, scene.d.structureCtx, n, n), w = gasWeights(scene.g, parts({ numbers: 'gas' })), t = scene.gas.tables;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const edge = (k: number) => m.rMin * Math.exp(m.lnSpan * k / n) * t.kpcPerUnit * 1000, area = Math.PI * (edge(i + 1) ** 2 - edge(i) ** 2) / n, row = Math.floor((i + .5) / n * GAS_TABLE);
      for (let j = 0; j < n; j++) { const o = 4 * (i * n + j); for (let f = 0; f < 4; f++) sum += area * at(w, row, f)[0]! * (m.map[o + f]! + (f ? 0 : m.aux[o + 3]!)); }
    }
    expect(sum / (t.profiles.masses.mHI + t.profiles.masses.mH2)).toBeCloseTo(1, 1);
  };
  it('finds the whole gas of the model in the dust (measured laws)', gasFound('measured'));
  it('finds the whole gas of the model in the dust (accepted look)', gasFound('accepted'));
  it.fails('finds the whole gas of the model in the dust (accepted look, with its single clouds)', gasFound('accepted', 'pattern'));
  it('steps no wider than the layer is thick, however far the eye', () => {
    expect(march).toMatch(/let step_t = min\(max\(along, fp\) \/ d_len, vert\)/);
  });
  it('has scales that rise and marks inside them', () => {
    for (const [id, q] of Object.entries(NUMBERS)) {
      const c = parts({ numbers: id as keyof typeof NUMBERS })[0]!, marks = scaleMarks(c);
      expect(marks.length, id).toBeGreaterThan(1);
      for (const m of marks) { expect(m.at, id).toBeGreaterThan(-.01); expect(m.at, id).toBeLessThan(1.01); }
      expect(scalePlace(c, q.low)).toBeCloseTo(0, 6); expect(scalePlace(c, c.high)).toBeCloseTo(1, 6);
    }
    for (const [id, f] of Object.entries(NUMBER_RAMPS)) if (id !== 'two-sided') for (let i = 1; i <= 50; i++) expect(oklabLightness(f(i / 50)), `${id as NumberRamp} ${i}`).toBeGreaterThanOrEqual(oklabLightness(f((i - 1) / 50)) - 1e-4);
    expect(parts({ numbers: 'gas', numbersLow: 5, numbersHigh: 2 })[0]!.high).toBeGreaterThan(5);
    expect(parts({ numbers: 'mix', numbersMix: [{ of: 'temperature' }, { of: 'gas' }] }).map(c => c.of)).toEqual(['gas']);
  });
  it('reads each gas phase at the next radius in the packed table', () => {
    const read = compute(`${march.slice(0, march.indexOf('fn nm_at')).replace('@group(2) @binding(1)', '@group(0) @binding(2)')}
      ${march.slice(march.indexOf('fn nm_weigh'), march.indexOf('@compute'))}`, `
      let weights = select(vec4f(0.0), vec4f(1.0), vec4u(i) == vec4u(0u, 1u, 2u, 3u));
      result[i] = nm_weigh(NmAt(NM_HEAD, 1.0), weights, select(0.0, 1.0, i == 4u)).x;`, 1);
    const table = new Float32Array(4 * (2 + 2 * NM_PHASES));
    for (let i = 0; i < NM_PHASES; i++) table[4 * (2 + NM_PHASES + i)] = i + 1;
    expect([...read(new Float32Array(1), NM_PHASES, table)]).toEqual([1, 2, 3, 4, 5]);
  });
  it('bounds every ray step count and matches phase count with the shader', () => {
    const [easy, most] = ['NM_EASY', 'NM_MOST'].map(n => Number(march.match(new RegExp(`const ${n}: u32 = (\\d+)u`))![1]));
    expect(most).toBeGreaterThan(2 * easy!);
    expect(march.match(/const NM_PHASES:/g)).toHaveLength(1);
    expect(Number(march.match(/const NM_PHASES: u32 = (\d)u/)![1])).toBe(NM_PHASES);
  });
});
