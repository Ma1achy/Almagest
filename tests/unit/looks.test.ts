import { describe, expect, it } from 'vitest';
import { currentGraph, installIdeal, installLook, library } from '../../src/engine/camera/graph/observe';
import { DEFAULT_LOOK, LOOKS, LUMA, lookFor, lookLevels, lookMatrix, lookWeights, type LookId } from '../../src/engine/camera/graph/looks';
import { EYE_BANDS, eyeBands, HYDROGEN, coneBands } from '../../src/makers/galaxy/physics/cones';
import { bandMean, lineFilterWeight } from '../../src/makers/galaxy/physics/gas/lines';
import { bandRedshift, compileBandLut, transportKey } from '../../src/makers/galaxy/spectra';
import { BAND_LUT_HEADER_VEC4S } from '../../src/engine/config';
import { LOOK_FLOATS, lookUniform } from '../../src/engine/gpu/look';
import { displayLevels, lookLevel } from '../../src/engine/camera/observe/tone';
import { defaultSessionState } from '../../src/session/renderer-session';

const ids = Object.keys(LOOKS) as LookId[];
// Mean f_nu of a black body through the cones.
const bands = (k: number) => EYE_BANDS.map(id => bandMean(id, um => 1/(um**3*Math.expm1(14387.769/(um*k)))));
const line = (nm: number, ids = EYE_BANDS) => ids.map(id => lineFilterWeight(id, nm/1000));
const colour = (m: number[][], v: number[]) => {
  const c = m.map(r => r.reduce((s, x, i) => s + x*v[i]!, 0)), y = c.reduce((s, x, i) => s + x*LUMA[i]!, 0);
  return c.map(x => x/y);
};

describe('developed looks', () => {
  it('render their white as neutral, cooler stars bluer and warmer ones redder', () => {
    for (const id of ids) {
      const m = lookMatrix(LOOKS[id].white);
      for (const c of colour(m, bands(LOOKS[id].white))) expect(Math.abs(c-1)).toBeLessThan(.08);
      const warm = colour(m, bands(3500)), blue = colour(m, bands(15000));
      expect(warm[0]!-warm[2]!).toBeGreaterThan(.5);
      expect(blue[2]!-blue[0]!).toBeGreaterThan(.5);
    }
  });

  it('keep a Sun-like star white, except in the press-style look', () => {
    const sun = (id: LookId) => { const c = colour(lookMatrix(LOOKS[id].white), bands(5772)); return c[2]!/c[0]!; };
    for (const id of ['signature', 'eye', 'night'] as const) expect(Math.abs(sun(id)-1)).toBeLessThan(.15);
    expect(sun('gallery')).toBeGreaterThan(1.15);
  });

  it('show the scene at rest in a look only, and leave its flux and every instrument alone', () => {
    const obs = (patch: object) => { const o = structuredClone(defaultSessionState(800, 500).obs); o.distanceMpc = 100; o.redshiftZ = .023; return Object.assign(o, patch); };
    const at = obs({}); installLook(at, 'signature');
    const moving = { ...at, showAtRest: false }, still = { ...at, redshiftZ: 0 };
    const lut = (o: typeof at) => Array.from(compileBandLut(o).lut);
    const [a, m, z] = [lut(at), lut(moving), lut(still)];
    const total = (v: number[], c: number) => v.reduce((s, x, i) => i >= BAND_LUT_HEADER_VEC4S*4 && i%4 === c ? s+x : s, 0);
    // Same colours as a galaxy at z = 0; only the flux scale differs.
    for (const c of [1, 2]) expect(total(a, c)/total(a, 0)).toBeCloseTo(total(z, c)/total(z, 0), 5);
    expect(total(m, 1)/total(m, 0)).not.toBeCloseTo(total(z, 1)/total(z, 0), 3);
    const ideal = obs({}); installLook(ideal, 'signature'); installIdeal(ideal);
    expect([bandRedshift(at), bandRedshift(moving), bandRedshift(ideal)]).toEqual([0, .023, .023]);
    expect(transportKey(at)).not.toBe(transportKey(moving));
  });

  it('give each gas line the colour of its wavelength', () => {
    const m = lookMatrix(LOOKS.signature.white);
    const oiii = colour(m, line(500.7)), ha = colour(m, line(656.3));
    // Teal: green and blue without red. Deep red: neither green nor blue.
    expect(oiii[0]!).toBeLessThan(0);
    expect(oiii[1]!).toBeGreaterThan(0); expect(oiii[2]!).toBeGreaterThan(.3*oiii[1]!);
    expect(ha[0]!).toBeGreaterThan(3); expect(Math.max(ha[1]!, ha[2]!)).toBeLessThan(.2);
    // The extra hydrogen exposure keeps the line's hue and touches no other line.
    for (const gain of HYDROGEN) {
      line(656.3, eyeBands(gain)).forEach((v, i) => expect(v).toBeCloseTo(gain*line(656.3)[i]!, 10));
      expect(line(500.7, eyeBands(gain))).toEqual(line(500.7));
    }
  });

  it('sample the cones on a coarse spectral grid without losing light', () => {
    const grid = Array.from({ length: 256 }, (_, i) => .1*1e4**(i/255));
    for (const b of coneBands(grid)) expect(b.weights.reduce((s, w) => s + w[1], 0)).toBeCloseTo(1, 10);
  });

  it('spread all of the glare and nothing more, at any height', () => {
    for (const id of ids) for (const height of [300, 945, 1890, 4320]) {
      const w = lookWeights(LOOKS[id], height);
      expect(w).toHaveLength(lookLevels(height));
      expect(w.reduce((s, x) => s + x[0], 0)).toBeCloseTo(1, 10);
    }
  });

  it('install as devices, identify themselves and leave without a trace', () => {
    const { obs } = defaultSessionState(800, 500);
    installIdeal(obs);
    expect(lookFor(obs)).toBeUndefined();
    expect(lookLevel(obs)).toEqual([0, 0, 0, 0]);
    expect(lookUniform(undefined, 500, 1)).toEqual(new Float32Array(LOOK_FLOATS));
    for (const id of ids) {
      installLook(obs, id);
      expect(currentGraph(obs).device.name).toBe(LOOKS[id].name);
      expect(displayLevels(obs)[2]).toBe(LOOKS[id].margin);
      expect(lookUniform(lookFor(obs), 500, 1)[3]).toBeCloseTo(id === 'world' ? 3 : 1+LOOKS[id].rolloff, 5);
    }
    installIdeal(obs);
    expect(currentGraph(obs).device.name).toBe('Ideal space camera');
    expect(displayLevels(obs)[0]).toBe(0);
    expect(new Set(library.map(d => d.name)).size).toBe(library.length);
  });

  it('open a fresh session with the gallery look', () => {
    expect(DEFAULT_LOOK).toBe('gallery');
    expect(defaultSessionState(800, 500).obs.look).toBe('gallery');
  });
});
