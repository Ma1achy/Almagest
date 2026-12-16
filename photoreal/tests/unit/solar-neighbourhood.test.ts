import { describe, expect, it } from 'vitest';
import {
  CATALOGUE_LOG_Z, CATALOGUE_V, POPULATION_REDDEST, ageForColour, catalogueStars, meanExtinctionV, ownedByCatalogue,
} from '../../src/photometric/scene/solar-neighbourhood';
import { generateProceduralSplats, PRESETS } from '../../src/photometric/procedural';
import { generateBaseStars } from '../../src/photometric/subsystems/camera-starfield';
import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../../src/photometric/types';
import { MILKY_WAY_KPC_PER_UNIT, MILKY_WAY_STRUCTURE, SUN_POSITION } from '../../src/photometric/milky-way';
import { attenuationKLambda, visualContinuum } from '../../src/photometric/spectra';

import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import cull from '../../src/shaders/photometric/tile-cull-count.wgsl?raw';
import psf from '../../src/shaders/photometric/star-population.wgsl?raw';

const kpc = MILKY_WAY_KPC_PER_UNIT;
const apparent = (s: { x: number; y: number; z: number; lum1e6LsunR: number }) => {
  const d = Math.hypot(s.x - SUN_POSITION[0], s.y - SUN_POSITION[1], s.z - SUN_POSITION[2]) * kpc;
  return 4.65 - 2.5 * Math.log10(s.lum1e6LsunR * 1e6) + 5 * Math.log10(d * 100) +
    meanExtinctionV(d, (s.z - SUN_POSITION[2]) * kpc / d);
};

describe('solar-neighbourhood catalogue', () => {
  const stars = catalogueStars(kpc);
  it('holds the naked-eye sky', () => {
    expect(stars.length).toBeGreaterThan(8000);
    // Sirius, V = -1.46, at 2.6 pc; r is about 0.1 mag fainter for an A1 star.
    const sirius = stars.reduce((a, b) => apparent(b) < apparent(a) ? b : a);
    expect(apparent(sirius)).toBeGreaterThan(-1.8);
    expect(apparent(sirius)).toBeLessThan(-1.0);
    expect(Math.hypot(sirius.x - SUN_POSITION[0], sirius.y - SUN_POSITION[1], sirius.z - SUN_POSITION[2]) * kpc)
      .toBeCloseTo(.0026, 3);
  });
  it('owns every catalogue star and nothing the Sun sees fainter', () => {
    // The rule is in r and the selection in V: allow V - r for the reddest stars.
    let owned = 0;
    for (const s of stars) {
      expect(apparent(s)).toBeLessThan(CATALOGUE_V + .5);
      owned += +ownedByCatalogue(s.x, s.y, s.z, s.lum1e6LsunR, kpc);
    }
    expect(owned / stars.length).toBeGreaterThan(.85);
    // A solar-type star at 100 pc (V ~ 9.8) stays procedural; an A0 V star there is owned.
    const at = [SUN_POSITION[0] + .1 / kpc, SUN_POSITION[1], SUN_POSITION[2]] as const;
    expect(ownedByCatalogue(...at, 1e-6, kpc)).toBe(false);
    expect(ownedByCatalogue(...at, 50e-6, kpc)).toBe(true);
  });
  it('packs retained procedural stars without holes before appending the catalogue', () => {
    const data = generateProceduralSplats({...PRESETS.spiral, ...MILKY_WAY_STRUCTURE});
    const ctx = data.structureCtx;
    const {buf, count} = generateBaseStars(ctx, data.resolvedStarLum1e6LsunR, ctx.params.nStellar, 1);
    expect(count).toBeGreaterThan(stars.length);
    let holes = 0;
    for (let i = 0; i < count; i++) {
      if (!buf[i * RADIATIVE_SPLAT_3D_FLOATS + Word.scale]) holes++;
    }
    expect(holes).toBe(0);
  });
  it('extinction grows with distance and saturates off the plane', () => {
    expect(meanExtinctionV(0, 0)).toBe(0);
    expect(meanExtinctionV(1, 0)).toBeCloseTo(1, 1);
    expect(meanExtinctionV(2, 1)).toBeLessThan(.11);
    expect(meanExtinctionV(2, .1)).toBeGreaterThan(meanExtinctionV(1, .1));
  });
  it('maps colour to a monotonic population age', () => {
    let last = 0;
    for (let gr = -.6; gr <= 1; gr += .05) {
      const age = ageForColour(gr);
      expect(age).toBeGreaterThanOrEqual(last);
      last = age;
    }
  });
});

describe('catalogue colours', () => {
  const stars = catalogueStars(kpc);
  const toward = (l: number, b: number) => {
    const r = Math.PI / 180, d = [-Math.cos(b * r) * Math.cos(l * r), Math.cos(b * r) * Math.sin(l * r), Math.sin(b * r)];
    return stars.reduce((best, s) => {
      const v = [s.x - SUN_POSITION[0], s.y - SUN_POSITION[1], s.z - SUN_POSITION[2]];
      const c = (v[0]! * d[0]! + v[1]! * d[1]! + v[2]! * d[2]!) / Math.hypot(...v);
      return c > best.c ? {c, s} : best;
    }, {c: -2, s: stars[0]!}).s;
  };
  // Hipparcos V, including the measured epoch of variable Betelgeuse.
  // Integrate a subpixel source near a clipped edge. The local model is dark.
  it.each([
    ['Sirius', 227.23, -8.89, -1.44],
    ['Canopus', 261.22, -25.29, -.62],
    ['Arcturus', 15.18, 69.11, -.05],
    ['Vega', 67.45, 19.24, .03],
    ['Betelgeuse', 199.79, -8.96, .45],
  ] as const)('%s deposits its Hipparcos magnitude without local model light', (_, l, b, v) => {
    const code = `
      ${cull.slice(cull.indexOf('fn catalogue_flux'), cull.indexOf('fn lut_header'))}
      ${psf.slice(psf.indexOf('fn star_erf'), psf.indexOf('fn star_psf_sigma'))}
      ${psf.slice(psf.indexOf('fn star_psf_axis'), psf.indexOf('fn star_lf'))}
      @group(0) @binding(0) var<storage,read_write> data: array<f32>;
      @compute @workgroup_size(1)
      fn main() {
        let flux = catalogue_flux(data[0], vec3f(data[2]), vec3f(1.), data[3]);
        var sum = 0.;
        for (var i = 0; i < 7; i++) {
          for (var j = 0; j < 7; j++) {
            sum += flux.y * star_axis(f32(i) + .5, .28, 7., .85) * star_axis(f32(j) + .5, 3.4, 7., .85);
          }
        }
        data[1] = sum;
      }`;
    const star = toward(l, b);
    const data = Float32Array.of(star.visualScale, 0, visualContinuum(star.age, CATALOGUE_LOG_Z),
      star.depth + star.av / 1.085736);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, {0: [data]});
    expect(Math.abs(22.5 - 2.5 * Math.log10(data[1]!) - v)).toBeLessThan(.02);
  });

  // Hipparcos B - V, Jester et al. 2005 g - r = 1.02 (B - V) - 0.22, de-reddened.
  it.each([
    ['Antares', 351.95, 15.06, 1.83],
    ['Betelgeuse', 199.79, -8.96, 1.85],
    ['Aldebaran', 180.97, -20.25, 1.54],
    ['Arcturus', 15.18, 69.11, 1.23],
  ] as const)('%s renders at its catalogue colour', (_, l, b, bv) => {
    const s = toward(l, b);
    expect(s.gr).toBeCloseTo(1.02 * bv - .22, 0);
    expect(s.gr).toBeGreaterThan(1);
    // Rendered g - r: the reddest population plus the intrinsic depth.
    const rendered = Math.min(s.gr, POPULATION_REDDEST) + 1.0857 * s.depth * (attenuationKLambda(.4686) - attenuationKLambda(.6166));
    expect(rendered).toBeCloseTo(s.gr, 3);
  });
});
