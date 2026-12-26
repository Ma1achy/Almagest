import { describe, expect, it } from 'vitest';
import { Kept } from '../../src/engine/body/kept';
import { atOnce } from '../../src/makers/galaxy/slices';
import { ANGLES, AIR_FLOATS, DEPTH, DEPTHS, LATERS, SKIES, SKY, airOver, airSteps, airTables, channelsOf, grains, mie, thinAir } from '../../src/engine/body/air';
import { gasScaleM } from '../../src/core/gas-scale';
import type { Bands } from '../../src/engine/body/frame';

const bands: Bands = { channels: [[[0.63, 1]], [[0.53, 1]], [[0.45, 1]]], z: 0 };

describe('the air of a sphere', () => {
  it('scatters from a small sphere as Mie theory has it', () => {
    // Bohren and Huffman 1983, appendix A: a radius of 0.525 um at 0.6328 um, m = 1.55.
    const one = mie(2 * Math.PI * 0.525 / 0.6328, 1.55, 0, [1, 0]);
    expect(one.extinction).toBeCloseTo(3.10543, 4);
    expect(one.scatter).toBeCloseTo(3.10543, 4);
    // Tiny grains: Rayleigh's law, and as much back as on.
    const x = 0.01, tiny = mie(x, 1.5, 0, [1, -1, 0]), m = (1.5 ** 2 - 1) / (1.5 ** 2 + 2);
    expect(tiny.scatter / (8 / 3 * x ** 4 * m * m)).toBeCloseTo(1, 3);
    expect(tiny.to[1]! / tiny.to[0]!).toBeCloseTo(1, 3);
    expect(tiny.to[2]! / tiny.to[0]!).toBeCloseTo(0.5, 3);
    expect(mie(8, 1.5, 0.01, [1]).scatter).toBeLessThan(mie(8, 1.5, 0.01, [1]).extinction);
  });

  it('has dust that takes blue light and throws it closer to the sun than red', () => {
    const red = grains(thinAir.dust, 0.65), blue = grains(thinAir.dust, 0.45);
    expect(blue.scatter / blue.extinction).toBeLessThan(red.scatter / red.extinction - 0.05);
    const at = (deg: number) => Math.round(Math.sqrt(deg / 180) * (ANGLES - 1));
    expect(blue.phase[at(2)]! / red.phase[at(2)]!).toBeGreaterThan(1.3 * blue.phase[at(25)]! / red.phase[at(25)]!);
  });

  it('has no coloured rings round the sun', () => {
    // Away from the sun the colour of the light that dust throws changes slowly: from one angle to the next by less than an eye could tell.
    const [red, green, blue] = [0.63, 0.53, 0.45].map(um => grains(thinAir.dust, um).phase) as [Float64Array, Float64Array, Float64Array], at = (deg: number) => Math.round(Math.sqrt(deg / 180) * (ANGLES - 1));
    for (const other of [red, blue]) for (let q = at(15); q < at(130); q++) expect(Math.abs(Math.log(other[q + 1]! / green[q + 1]! / (other[q]! / green[q]!)))).toBeLessThan(0.02);
  });

  it('keeps the light it is given', () => {
    const t = airTables(thinAir, 3.3895e6, 3.71, bands, [0.2, 0.15, 0.1]), C = channelsOf(thinAir, 3.71, bands), H = gasScaleM(thinAir, 3.71);
    expect(t).toHaveLength(AIR_FLOATS);
    expect(t.every(Number.isFinite)).toBe(true);
    for (let c = 0; c < 3; c++) {
      const high = SKIES + 4 * (SKY[1] - 1) + c, y = Math.sqrt(9 / (9 + 8 * H / 1e3)) * (DEPTH[0] - 1), up = (i: number) => t[DEPTHS + 4 * (i * DEPTH[1] + DEPTH[1] - 1) + c]!, depth = up(Math.floor(y)) + (up(Math.floor(y) + 1) - up(Math.floor(y))) * (y % 1);
      // Straight down: gas and dust without the peak, 0.4 deep at 0.55 um.
      expect(depth).toBeCloseTo(C[c]!.gas * H + thinAir.dust.depth * (C[c]!.dust - C[c]!.peak * C[c]!.scatter) / channelsOf(thinAir, 3.71, { channels: [[[0.55, 1]], [[0.55, 1]], [[0.55, 1]]], z: 0 })[0]!.dust, 2);
      // Beam and sky together never bring more than comes in, with light sent up by the ground and back.
      expect(Math.exp(-depth) + t[high]!).toBeLessThan(1.01);
      expect(t[high]!).toBeGreaterThan(0.01);
    }
  });

  it('is not drawn where its bands are not known', () => {
    const t = airTables(thinAir, 3.3895e6, 3.71, { channels: [[[12, 1]], [[11, 1]], [[10, 1]]], z: 0 }, [0.2, 0.2, 0.2]);
    // No depth, no light of its own; LATERS holds the light sent up by the ground, which nothing here scatters.
    for (const [from, to] of [[4, 20], [DEPTHS, LATERS], [SKIES, AIR_FLOATS]] as const) expect(t.subarray(from, to).every(v => v === 0)).toBe(true);
  });
});

describe('tables made ahead', () => {
  it('follow the colour of the ground as if made for it', () => {
    const bands = { channels: [[[0.63, 1]], [[0.53, 1]], [[0.45, 1]]] as [number, number][][], z: 0 }, parts = atOnce(airSteps(thinAir, 3.3895e6, 3.71, bands));
    const at = (g: number) => airOver(parts, [g, g, g]), [none, half, all] = [at(0), at(0.4), at(0.8)];
    for (let i = LATERS; i < AIR_FLOATS; i++) if (i % 4 < 3) expect(half[i]).toBeCloseTo((none[i]! + all[i]!) / 2, 6);
    expect(all[SKIES + 4 * (SKY[1] - 1)]!).toBeGreaterThan(none[SKIES + 4 * (SKY[1] - 1)]!);
    expect([...half.slice(20, 23)]).toEqual([...new Float32Array([0.4, 0.4, 0.4])]);
  });
  it('are there when asked for, made once, and only the last few are held', async () => {
    let made = 0; const kept = new Kept<number>(2), work = function* () { yield; return ++made; };
    await kept.soon('a', work); expect(kept.get('a', work)).toBe(1); await kept.soon('a', work); expect(made).toBe(1);
    kept.get('b', work); kept.get('a', work); kept.get('c', work); expect(kept.get('a', work)).toBe(1); expect(kept.get('b', work)).toBe(4);
  });
});
