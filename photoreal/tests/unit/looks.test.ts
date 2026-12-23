import { describe, expect, it } from 'vitest';
import { currentGraph, installIdeal, installLook, library } from '../../src/graph/observe';
import { DEFAULT_LOOK, LOOKS, LUMA, lookFor, lookLevels, lookMatrix, lookWeights, type LookId } from '../../src/graph/looks';
import { LOOK_FLOATS, lookUniform } from '../../src/photometric/gpu/look';
import { displayLevels, lookLevel } from '../../src/photometric/observe/tone';
import { defaultSessionState } from '../../src/session/renderer-session';

const ids = Object.keys(LOOKS) as LookId[];
// Mean f_nu of a black body in F625W, F555W and F475W.
const bands = (k: number) => [[550, 710], [465, 615], [400, 550]].map(([lo, hi]) => {
  let sum = 0;
  for (let i = 0; i < 80; i++) { const l = lo! + (hi!-lo!)*(i+.5)/80; sum += 1/(l**3*Math.expm1(1.4387769e7/(l*k))); }
  return sum;
});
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
