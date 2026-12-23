import { describe, expect, it } from 'vitest';
import { currentGraph, installIdeal, installLook, library } from '../../src/graph/observe';
import { DEFAULT_LOOK, LOOKS, LUMA, lookFor, lookLevels, lookMatrix, lookWeights, type LookId } from '../../src/graph/looks';
import { EYE_BANDS, EYE_HA_BANDS, HALPHA_GAIN, coneBands } from '../../src/photometric/physics/cones';
import { bandMean, lineFilterWeight } from '../../src/photometric/physics/gas/lines';
import { bandRedshift } from '../../src/photometric/spectra';
import { LOOK_FLOATS, lookUniform } from '../../src/photometric/gpu/look';
import { displayLevels, lookLevel } from '../../src/photometric/observe/tone';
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
    for (const id of ['signature', 'eye', 'night'] as const) expect(Math.abs(sun(id)-1)).toBeLessThan(.07);
    expect(sun('gallery')).toBeGreaterThan(1.15);
  });

  it('see the scene in its own frame, so a distant nebula keeps its red', () => {
    const at = (bandIds: string[], redshiftZ: number) => bandRedshift({ bandIds, redshiftZ } as never);
    expect(at(['eye.l+ha', 'eye.m+ha', 'eye.s+ha'], .023)).toBe(0);
    expect(at(['hst.acs.f814w', 'hst.acs.f555w', 'hst.acs.f435w'], .023)).toBe(.023);
  });

  it('give each gas line the colour of its wavelength', () => {
    const m = lookMatrix(LOOKS.signature.white);
    const oiii = colour(m, line(500.7)), ha = colour(m, line(656.3));
    // Teal: green and blue without red. Deep red: neither green nor blue.
    expect(oiii[0]!).toBeLessThan(0);
    expect(oiii[1]!).toBeGreaterThan(0); expect(oiii[2]!).toBeGreaterThan(.3*oiii[1]!);
    expect(ha[0]!).toBeGreaterThan(3); expect(Math.max(ha[1]!, ha[2]!)).toBeLessThan(.2);
    // The extra hydrogen exposure keeps the line's hue and touches no other line.
    line(656.3, EYE_HA_BANDS).forEach((v, i) => expect(v).toBeCloseTo(HALPHA_GAIN*line(656.3)[i]!, 10));
    expect(line(500.7, EYE_HA_BANDS)).toEqual(line(500.7));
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
      expect(lookUniform(lookFor(obs), 500, 1)[3]).toBeCloseTo(1+LOOKS[id].rolloff, 5);
    }
    installIdeal(obs);
    expect(currentGraph(obs).device.name).toBe('Ideal space camera');
    expect(displayLevels(obs)[0]).toBe(0);
    expect(new Set(library.map(d => d.name)).size).toBe(library.length);
  });

  it('do not change the shipped default', () => {
    expect(DEFAULT_LOOK).toBeUndefined();
    expect(defaultSessionState(800, 500).obs.look).toBeUndefined();
  });
});
