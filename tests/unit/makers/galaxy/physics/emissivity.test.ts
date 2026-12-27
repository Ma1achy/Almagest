import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { composition } from '../../../../../src/makers/galaxy/physics/abundances';
import { params } from '../../../../../src/makers/galaxy/physics/data/params';
import { topHat } from '../../../../../src/makers/galaxy/physics/spectrum/band';
import { EV, H, evOfNu, integrateLog, nuOfEv, umOfNu } from '../../../../../src/core/light/spectrum-domain';
import { ElementEmissivity, SOLAR, elementWeights } from '../../../../../src/makers/galaxy/physics/spectrum/element-emissivity';
import { freeFreeEmissivity } from '../../../../../src/makers/galaxy/physics/spectrum/freefree';

const b = readFileSync(new URL('../../../../../src/makers/galaxy/physics/data/light/element-emissivity.u16', import.meta.url));
const raw = new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const umOfEv = (ev: number) => umOfNu(nuOfEv(ev));
const only = (z: number) => new ElementEmissivity(raw, SOLAR.map((_, i) => +(i === z - 1)));
const ratio = (a: number, c: number) => a / c;

describe('element emissivity', () => {
  it('gives hydrogen the free-free formula where nothing else emits', () => {
    for (const [lo, hi, T] of [[1e3, 5e3, 1e8], [300, 2000, 3e7], [0.01, 1, 1e6]] as const) {
      const ff = integrateLog((nu) => freeFreeEmissivity(nu, T), lo * EV / H, hi * EV / H);
      expect(ratio(only(1).power(lo, hi, T), ff), `${T} K`).toBeGreaterThan(0.97);
      expect(ratio(only(1).power(lo, hi, T), ff), `${T} K`).toBeLessThan(1.05);
    }
  });
  it('puts the helium-like and hydrogen-like oxygen lines where they belong', () => {
    const o = only(8), at = (ev: number, T: number) => o.power(ev * 0.98, ev * 1.02, T);
    // O VII 561-574 eV near 2e6 K, O VIII 654 eV near 3e6 K; both far above the gap between them.
    expect(at(568, 2e6) / at(610, 2e6)).toBeGreaterThan(30);
    expect(at(654, 5e6) / at(568, 5e6)).toBeGreaterThan(1);
    expect(at(654, 1.5e6) / at(568, 1.5e6)).toBeLessThan(0.3);
  });
  it('averages a passband to its own power', () => {
    const g = new ElementEmissivity(raw, SOLAR.map((x) => 10 ** (x - 12)));
    // A photon-counting mean over ln nu, times nu, integrates to the power.
    for (const w of [0.3, 1.2]) {
      const p = topHat(umOfEv(900), w, 400), e = evOfNu(p.nu[0]!), f = evOfNu(p.nu[p.nu.length - 1]!);
      const sum = p.nu.reduce((s, nu) => s + g.mean(topHat(umOfEv(evOfNu(nu)), w / 400, 1), 5e6) * nu * w / 400, 0);
      expect(ratio(sum, g.power(Math.min(e, f), Math.max(e, f), 5e6))).toBeCloseTo(1, 1);
      const plain = p.nu.reduce((s, nu) => s + g.mean(topHat(umOfEv(evOfNu(nu)), 0), 5e6), 0) / 400;
      expect(ratio(g.mean(p, 5e6), plain)).toBeCloseTo(1, 1);
    }
  });
  it('weights by the scene composition and refuses temperatures it lacks', () => {
    const w = elementWeights(composition(params.solarOH, 'ionised', 1e-3, 0));
    expect(w).toHaveLength(30);
    expect(w[7]! / 10 ** (SOLAR[7] - 12)).toBeGreaterThan(1);   // the ISM holds more oxygen than the photosphere
    expect(w[19]! / w[25]!).toBeCloseTo(10 ** (SOLAR[19] - SOLAR[25]), 6);
    expect(() => new ElementEmissivity(raw, w).power(500, 2000, 1e3)).toThrow(RangeError);
  });
});
