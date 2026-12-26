import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOST_GALAXIES, CATALOGUE_DENSITY, axesOf, between, dimming, firstLight, keyOf, meanWord, pickSpot, skyTable, spectrumAt, spots, type View } from '../../src/universe/sky';
import { addressOf, gone } from '../../src/session/universe';
import type { Vec3 } from '../../src/universe/interface';
import { fluxOf, galaxyAt, listed } from './universe-fixtures';

const BASE = 5000, WAVES = [0.65, 0.55, 0.45];
const view = (more: Partial<View> = {}): View => ({ width: 640, height: 400, focal: 600, rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], eye: [0, 0, 0], ...more });

describe('the catalogue as rows of the sky', () => {
  it('keeps all the light of a galaxy, as a point and as two parts', () => {
    for (const far of [400, 1]) {
      const g = galaxyAt([0.01 * far, 0, -far]), { data, counts } = skyTable(view(), [g], WAVES, BASE, new Set());
      expect(counts.galaxies).toBe(1); expect(counts.rows).toBe(far > 100 ? 1 : 2);
      const d = Math.hypot(...g.at), got = fluxOf(data, BASE);
      WAVES.forEach((um, c) => expect(got[c]! / (spectrumAt(g, um) * dimming(d, 0))).toBeCloseTo(1, 1.8));
    }
  });
  it('shows a far one as large as its size over the distance it had then, and so much fainter for its area', () => {
    // The disc's row of a large galaxy at 3000 Mpc of today: half-light radius in arcseconds, and its light.
    const at = (z: number) => { const g = galaxyAt([0, 0, -3000], undefined, { z, discKpc: 400, ballKpc: 300 }), { data } = skyTable(view({ focal: 6000 }), [g], WAVES, BASE, new Set()), first = data[2]!, row = [0, 1].map(i => 4 * (data[4 * first + 8 * i + 3]! - BASE)).find(o => data[o + 5] === 1)!, s = spots(view({ focal: 6000 }), [g])[0]!; return { arcsec: data[row + 3]!, light: fluxOf(data, BASE)[1]! / spectrumAt(g, WAVES[1]! / (1 + z)), px: s.size }; }, here = at(0);
    expect(here.arcsec).toBeCloseTo(400 / 3e6 * 648000 / Math.PI, 3);
    for (const z of [.1, 1, 2.5]) {
      const there = at(z), then = 3000 / (1 + z); expect(there.arcsec / (.4 / then * 648000 / Math.PI)).toBeCloseTo(1, 5); expect(there.px / here.px).toBeCloseTo(1 + z, 9);
      // Per frequency, at the wavelength it left with: (1 + z)^-3. Shorter light than hydrogen lets through is not asked for here.
      if (z < 2) expect(there.light / there.arcsec ** 2 / (here.light / here.arcsec ** 2) * (1 + z) ** 3).toBeCloseTo(1, 1.8);
    }
  });
  it('lists a galaxy in every tile its light reaches, and in no other', () => {
    const { data } = skyTable(view(), [galaxyAt([0, 0, -300]), galaxyAt([20, -30, -300])], WAVES, BASE, new Set());
    expect(listed(data)).toBe(true);
  });
  it('leaves out what the march draws, what lies behind the eye and what is over the limit', () => {
    const all = Array.from({ length: 50 }, (_, i) => galaxyAt([i - 25, 0, i === 3 ? 300 : -300], `9/0/0/0/${i}`));
    expect(skyTable(view(), all, WAVES, BASE, new Set(['9/0/0/0/7'])).counts.galaxies).toBe(48);
    expect(skyTable(view(), all, WAVES, BASE, new Set(), 10).counts.galaxies).toBe(10);
    expect(MOST_GALAXIES).toBeLessThanOrEqual(8192);
  });
  it('reports only sources that reached the sky buffer, once per galaxy', () => {
    const front = galaxyAt([0, 0, -1], 'front'), back = galaxyAt([0, 0, 1], 'back');
    const hidden = galaxyAt([0, 0, -1], 'hidden'), beyond = galaxyAt([0, 0, -1], 'beyond');
    const table = skyTable(view(), [back, hidden, front, beyond], WAVES, BASE, new Set(['hidden']), 1);
    expect(table.counts.rows).toBe(2);
    expect(table.drawn).toEqual([front]);
  });
  it('routes catalogue light around both painted sky paths and the implicit halo', () => {
    const source = (file: string) => readFileSync('src/engine/' + file, 'utf8');
    expect(source('renderer.ts')).toMatch(/if \(universe\) \{[^}]*extraUniformF32\[35\] = 1/);
    const layers = source('light/sky/sky-layers.wgsl');
    expect(layers).toContain('fn catalogue_sky() -> bool { return u_sky.foreground_cfg.w > .5; }');
    for (const condition of ['obs.lens_cfg0.x<.5', '!fused', 'u_sky.sky_fx_cfg.x > .5'])
      expect(layers).toContain('if (!catalogue_sky() && ' + condition + ')');
    expect(source('points/shaders/scene-tiles.wgsl')).toContain('!catalogue_sky() && obs.sky_cfg.x');
    expect(source('points/shaders/field-tiles.wgsl')).toContain('p_px, catalogue_sky())');
  });
  it('halves the list rather than pass the end of the buffer', () => {
    const near = Array.from({ length: 1200 }, (_, i) => galaxyAt([0, 0, -0.03 - 1e-6 * i], `9/0/0/0/${i}`)), { data, counts } = skyTable(view({ width: 3024, height: 1890, focal: 3000 }), near, WAVES, BASE, new Set());
    expect(data.byteLength).toBeLessThanOrEqual(16 << 20); expect(counts.galaxies).toBeGreaterThan(0); expect(counts.galaxies).toBeLessThan(1200);
  });
  it('gives the catalogue unit weight without a painted sky', () => {
    expect(CATALOGUE_DENSITY).toBe(.35);
    const x = 1e-3; expect(Math.fround(meanWord([x])[0]!) * (CATALOGUE_DENSITY / .35) * 0.5).toBeCloseTo(x, 8);
  });
  it('dims by the square of the distance and reddens with the shift', () => {
    expect(dimming(100, 0) / dimming(200, 0)).toBeCloseTo(4, 6);
    const g = galaxyAt([0, 0, -1]), colour = (z: number) => spectrumAt(g, 0.65 / (1 + z)) / spectrumAt(g, 0.45 / (1 + z));
    expect(colour(0.3)).toBeGreaterThan(colour(0));
  });
  it('has the first light of a black body: 2.7 K peaks near a millimetre, 384 MJy/sr there, and nothing in visible light', () => {
    const MJy = 1e6 / 3.6307805e-6 / (648000 / Math.PI) ** 2;   // nMgy per square arcsecond in 1 MJy/sr
    expect(firstLight(1871) / MJy).toBeGreaterThan(375); expect(firstLight(1871) / MJy).toBeLessThan(393);
    expect(firstLight(0.55)).toBe(0); expect(firstLight(1000, 9)).toBeGreaterThan(firstLight(1000));
  });
  it('picks what is under the pointer', () => {
    const list = [galaxyAt([0, 0, -300], 'a/0/0/0/0'), galaxyAt([60, 0, -300], 'b/0/0/0/0')], s = spots(view(), list);
    expect(pickSpot(s, 322, 201)!.seen.key).toBe('a/0/0/0/0'); expect(pickSpot(s, 440, 204)!.seen.key).toBe('b/0/0/0/0'); expect(pickSpot(s, 100, 100)).toBeNull();
  });
  it('turns discs by the rule of the names, into right-handed axes', () => {
    for (const [z, t] of [[[0, 0, 1], 0.3], [[0.6, 0, 0.8], 0.9], [[0, -1, 0], 0]] as [Vec3, number][]) {
      const [a, b, c] = axesOf(z, t), x = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      x.forEach((v, i) => expect(v).toBeCloseTo(c[i]!, 12));
    }
  });
  it('reads addresses back from text and refuses others', () => {
    const a = { level: 10, cell: [107, -334, 77] as Vec3, path: [0, 16789504] };
    expect(addressOf(keyOf(a))).toEqual(a);
    for (const bad of ['', '10/1/2', '3/0/0/0/0', '9/a/0/0/0', '9/0/0/0/1/2/3/4/5/6']) expect(() => addressOf(bad)).toThrow(RangeError);
  });
});

describe('a flight between galaxies', () => {
  it('starts and ends at rest beside them and never turns back', () => {
    let last = 0;
    for (let s = 0; s <= 1.0001; s += 0.01) { const x = gone(s, 100, 0.05, 0.2); expect(x).toBeGreaterThanOrEqual(last - 1e-9); last = x; }
    expect(gone(0, 100, 0.05, 0.2)).toBeCloseTo(0, 6); expect(gone(1, 100, 0.05, 0.2)).toBeCloseTo(100, 6);
  });
  it('keeps metres over a hundred megaparsecs', () => {
    const a = { cell: [96, 224, 96] as Vec3, offset: [0.25, 0, 0] as Vec3 }, b = { cell: [196, 224, 96] as Vec3, offset: [0.25 + 1e-6, 0, 0] as Vec3 };
    expect(between(a, b)[0] - 100).toBeCloseTo(1e-12, 13);
  });
});

describe('with the switch off', () => {
  it('no shader knows of the catalogue', () => {
    const dir = 'src', named = readdirSync(dir, { recursive: true }).map(f => join(dir, String(f))).filter(f => f.endsWith('.wgsl') && /universeSky|SkySource|universe\/sky/.test(readFileSync(f, 'utf8')));
    expect(named).toEqual([]);
  });
});
