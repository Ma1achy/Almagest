import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BAR_AREA, BAR_Q, barPoint, barShape, BAR_THIN, LENS, lensAxis } from '../../src/photometric/physics/stellar-bar';
import { armState } from '../../src/photometric/physics/gas/arm-state';
import { NUCLEAR_RING } from '../../src/photometric/physics/gas/profiles';
import { LOG_GAIN, LOG_TOTAL, SHIFT_GAIN, STRUCTURE_BEND, STRUCTURE_PERIODS } from '../../src/photometric/physics/gas/disc-structure';
import { defaultDustFieldParams, dustField, dustPoint, dustRise, logSpiralShear, RISE_KPC } from '../../src/photometric/physics/dust/field';
import { fastField } from '../../src/photometric/physics/dust/fast-field';
import { GAMER_LANES, gamerLut, LUT_N } from '../../src/photometric/physics/dust/gamer';
import { digest, LANE_LUT_DIGEST } from '../../src/photometric/physics/dust/gamer-lut';
import { vtDustField } from '../../src/photometric/volume/fill-tables';
import { half } from '../../src/photometric/volume/young-map';
import { MOTTLE, MOTTLE_FINE, MOTTLE_OFFSET, discSurface } from '../../src/photometric/physics/stellar-disc';
import { stellarPattern } from '../../src/photometric/stellar-volume';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { findScenario } from '../../src/photometric/presets';

const wgsl = (name: string) => readFileSync(new URL(`../../src/shaders/photometric/${name}.wgsl`, import.meta.url), 'utf8');
const list = (code: string, name: string) => code.match(new RegExp(`const ${name} = \\w+<?[^(]*\\(([^)]*)\\)`))![1]!.split(',').map(Number);
const number = (code: string, name: string) => Number(code.match(new RegExp(`const ${name}(?:: f32)? = ([\\d.]+)`))![1]);

describe('bar and its lens', () => {
  it('holds unit light at any axis ratio, and its points follow it', () => {
    for (const q of [.2, BAR_Q, .7]) {
      const n = 600; let sum = 0, inner = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const u = (i + .5) / n, v = (j + .5) / n, s = 4 * barShape(u, v, q) / n / n; sum += s; if (Math.hypot(u, v) < .3) inner += s; }
      expect(sum).toBeCloseTo(1, 2);
      let hit = 0; const m = 40000;
      for (let k = 0; k < m; k++) { const [u, v] = barPoint((k + .5) / m, (k * .6180339887) % 1, q); if (Math.hypot(u, v) < .3) hit++; }
      expect(hit / m).toBeCloseTo(inner, 1.7);
    }
  });
  it('is the same law in the shader', () => {
    const code = wgsl('stellar-field');
    expect(code).toContain(`${String(1 - LENS.share).slice(1)} * bar_part(u, v / (${String(BAR_THIN).slice(1)} * axis), 2.7) / (${String(BAR_AREA).slice(1)}`);
    expect(code).toContain(`${String(LENS.share).slice(1)} * bar_part(u / ${String(LENS.length).slice(1)}, v / (${String(LENS.length).slice(1)} * lens_axis(axis)), ${LENS.c})`);
    expect(code).toContain('min(.95, .74 * sqrt(q / .37))');
    expect(lensAxis(BAR_Q)).toBeCloseTo(LENS.q, 12);
  });
});

describe('structure shared by the gas maps and the star map', () => {
  it('has the same constants in the shader', () => {
    const code = wgsl('disc-structure');
    list(code, 'PERIOD').forEach((v, i) => expect(v).toBeCloseTo(STRUCTURE_PERIODS[i]!, 5));
    list(code, 'LOG_GAIN').forEach((v, i) => expect(v).toBeCloseTo(LOG_GAIN[i]!, 5));
    list(code, 'SHIFT_GAIN').forEach((v, i) => expect(v).toBeCloseTo(SHIFT_GAIN[i]!, 5));
    expect(number(code, 'LOG_TOTAL')).toBeCloseTo(LOG_TOTAL, 5);
    expect(number(code, 'BEND_PERIOD')).toBe(STRUCTURE_BEND.period);
    expect(number(code, 'BEND_REACH')).toBe(STRUCTURE_BEND.reach);
    expect(list(wgsl('stellar-source'), 'MOTTLE')).toEqual([MOTTLE.old, MOTTLE.middle]);
    expect(number(wgsl('stellar-source'), 'MOTTLE_FINE')).toBe(MOTTLE_FINE);
    expect(list(wgsl('stellar-source'), 'MOTTLE_OFFSET')).toEqual([...MOTTLE_OFFSET]);
    expect(wgsl('gas-maps')).toContain('// #import ./disc-structure.wgsl');
  });
});

it('draws dust out upwards without a jump or a fold', () => {
  let last = -Infinity;
  for (let d = -3; d <= 3; d += .001) { const z = dustRise(d, .16); expect(z).toBeGreaterThan(last); expect(z - Math.max(last, -9)).toBeLessThan(last === -Infinity ? 99 : .00101); last = z; }
  expect(dustRise(.1, .16)).toBe(.1);
  expect(dustRise(5, 0)).toBe(5);
});

describe('one barred spiral', () => {
  const params = { ...findScenario('barred').params, generator: 'measured' as const }, made = generateProceduralSplats(params), ctx = made.structureCtx, g = ctx.gas!.tables.profiles, k = ctx.units.kpcPerUnit;
  it('has arms that differ, and alike ones when told so', () => {
    const at = (arm: number, r: number) => armState(ctx, arm, r).gain;
    let sum = 0, apart = 0, n = 0;
    for (let r = 4; r < 11; r += .1) { sum += at(0, r) + at(1, r); apart += Math.abs(Math.log(at(0, r) / at(1, r))); n++; }
    expect(sum / 2 / n).toBeGreaterThan(.4); expect(sum / 2 / n).toBeLessThan(1.6);
    expect(apart / n).toBeGreaterThan(.2);
    const even = { ...ctx, params: { ...params, asymmetry: 0 } };
    expect(armState(even, 0, 6)).toEqual({ gain: 1, width: 1 });
  });
  it('keeps the molecular mass and piles what the bar swept in into a ring', () => {
    let mass = 0; const step = .002;
    for (let r = step / 2; r < 60; r += step) mass += 2 * Math.PI * r * g.sigmaH2(r) * step * 1e6;
    expect(mass / g.masses.mH2).toBeCloseTo(1, 2);
    const ring = NUCLEAR_RING.radius * g.swept!.length;
    expect(g.sigmaH2(ring)).toBeGreaterThan(3 * g.sigmaH2(1.8 * ring));
    expect(g.sigmaH2(ring)).toBeGreaterThan(g.sigmaH2(.6 * ring));
  });
  it('bears its stars in nests of the measured dimension, of all sizes, with whole shares', () => {
    const rows = ctx.young!, knots: [number, number][] = [], sizes: number[] = [], total = [0, 0];
    for (let i = 0; i < rows.length; i += 5) { total[0]! += rows[i + 3]!; total[1]! += rows[i + 4]!; if (rows[i + 3]! > 0) { knots.push([rows[i]! * k, rows[i + 1]! * k]); sizes.push(rows[i + 2]! * k * 1000); } }
    expect(total[0]).toBeCloseTo(1, 4); expect(total[1]).toBeCloseTo(1, 4);
    sizes.sort((a, b) => a - b);
    expect(sizes[Math.floor(.95 * sizes.length)]! / sizes[Math.floor(.05 * sizes.length)]!).toBeGreaterThan(4);
    // Pairs closer than r go as r^D: between 60 and 400 pc.
    const count = (r: number) => { let n = 0; for (let i = 0; i < knots.length; i += 2) for (let j = 0; j < knots.length; j++) if (i !== j && Math.hypot(knots[i]![0] - knots[j]![0], knots[i]![1] - knots[j]![1]) < r) n++; return n; };
    const d = Math.log(count(.4) / count(.06)) / Math.log(.4 / .06);
    console.log('dimension of the young groups', d.toFixed(2));
    expect(d).toBeGreaterThan(.7); expect(d).toBeLessThan(1.8);
  });
  it('mottles the disc without changing its light', () => {
    const n = 256, half = 4.6, pattern = stellarPattern(ctx, 8), map = discSurface(ctx, pattern, n, half), still = discSurface({ ...ctx, params: { ...params, armStrength: 0 } }, stellarPattern({ ...ctx, lightAges: ctx.lightAges, params: { ...params, armStrength: 0 } }, 8), n, half);
    for (const c of [0, 1]) { let a = 0, b = 0; for (let i = c; i < map.length; i += 2) { a += map[i]!; b += still[i]!; } expect(a / b).toBeGreaterThan(.985); expect(a / b).toBeLessThan(1.015); }
  });
});

describe('the dust noise of these galaxies', () => {
  const lanes = { ...defaultDustFieldParams(4.3), lanes: true, shear: 2.4, vertical: 1.087, rise: RISE_KPC / 4.3, drive: [.9, .5] as [number, number] };
  it('is asked for by galaxies of the measured laws, never by the accepted look', () => {
    const row = (generator: 'measured' | 'accepted') => vtDustField(generateProceduralSplats({ ...findScenario('barred').params, generator }).structureCtx, {}, true);
    const own = row('measured'), old = row('accepted');
    expect(own[31]).toBe(GAMER_LANES.sheets); expect(own[2]).toBeCloseTo(2.4 * Math.sign(own[2]!), 6); expect(own[11]).toBeLessThan(0);
    expect(old[31]).toBe(0); expect(old[11]).toBe(1);
  });
  it('reads the same through the fast sampler as through the slow one', () => {
    const turn = logSpiralShear(lanes), fast = fastField({ ...lanes, turn, plane: () => 0 });
    let worst = 0, spread = 0;
    for (let i = 0; i < 300; i++) {
      const p = [2 * Math.cos(i), 1.6 * Math.sin(1.7 * i), .04 * Math.sin(2.3 * i)] as const, width = 10 ** (-4 + 2.4 * ((i * .618) % 1));
      const slow = dustField(lanes, null, dustPoint(p, p[2], lanes.rise), width, turn);
      worst = Math.max(worst, Math.abs(Math.log(fast(...p, width) / slow))); spread += Math.log(slow) ** 2 / 300;
    }
    expect(Math.sqrt(spread)).toBeGreaterThan(.3); expect(worst).toBeLessThan(.12);
  });
  it('has the table that cloud/galaxy-real baked', () => {
    const bytes = readFileSync(new URL('../../src/photometric/physics/data/gamer-lut-lanes.r16f', import.meta.url));
    expect(digest(new Uint8Array(bytes))).toBe(LANE_LUT_DIGEST);
    const asset = new Uint16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)), fresh = gamerLut(GAMER_LANES), slice = LUT_N * LUT_N;
    // Slices: the four bands as lines, then the first on surfaces, where the fresh one has it first.
    for (const [from, to] of [[4, 0], [1, 1], [2, 2], [3, 3]] as const) for (let i = 0; i < slice; i += 7) expect(Math.abs(half(asset[from * slice + i]!) - fresh[4 * (to * slice + i)]!)).toBeLessThan(.02);
  });
});
