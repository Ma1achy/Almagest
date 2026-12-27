import { describe, expect, it } from 'vitest';
import { ageAt } from '../../../../src/universe/census/cosmos';
import { CLUMPED, COLUMNS, formation, formationTable } from '../../../../src/universe/census/formation';
import { AGE_GROUPS, galaxy } from '../../../../src/universe/census/galaxy';
import { pathOf } from '../../../../src/universe/census/population';
import { EXPONENTIAL, packSprite, sprite, spriteLight, SPRITE_FLOATS, VAUCOULEURS } from '../../../../src/universe/census/sprite';
import { mixedDisc, packAges, starAges } from '../../../../src/makers/galaxy/physics/stars/star-ages';
import { drawnParams } from '../../../../src/makers/galaxy/catalogue/census-drawn';
import { addLight, BAND_NAMES, NB } from '../../../../src/universe/census/starlight';

const name = (i: number) => ({ hi: 91, lo: i }), ask = (i: number, m = 1.2e12, z = 0) => ({ name: name(i), path: pathOf(name(i), m, z), t: ageAt(z) });
const median = (x: number[]) => x.sort((a, b) => a - b)[x.length >> 1]!;
const mags = (a: number, b: number) => -2.5 * Math.log10(a / b);

describe('light by age', () => {
  it('adds up to the record in every band, at every age of the universe', () => {
    for (const z of [0, 1, 3, 8]) for (let i = 0; i < 12; i++) {
      const g = galaxy(ask(i, 8e11, z));
      BAND_NAMES.forEach((b, q) => {
        let s = 0;
        for (let k = 0; k < AGE_GROUPS; k++) s += g.byAge[k * NB + q]!;
        expect(s / g.light[b]).toBeCloseTo(1, 9);
      });
    }
  });
  it('spread over the disc and the spheroid, none is lost', () => {
    for (let i = 0; i < 12; i++) {
      const f = formation(ask(i)), g = f.galaxy, dR = g.discScale / 40;
      let disc = 0;
      for (let R = dR / 2; R < 25 * g.discScale; R += dR) for (const p of f.at(R)) disc += p.light * 2 * Math.PI * R * dR;
      expect((disc + f.spheroid.light) / g.light.r).toBeCloseTo(1, 2);
    }
  });
  it('is the same galaxy with and without its past', () => {
    expect(formation(ask(5)).galaxy).toEqual(galaxy(ask(5)));
  });
  it('a table of 32 rows reads back within 2 %', () => {
    const f = formation(ask(3)), t = formationTable(f), w = COLUMNS.length;
    for (let R = 0.13; R < 5 * f.galaxy.discScale; R *= 1.4) f.at(R).forEach((p, i) => {
      const x = Math.sqrt(R / t.reach) * (t.rows - 1), at = (k: number) => t.reach * (k / (t.rows - 1)) ** 2, j = Math.floor(x), v = (k: number, c: number) => t.data[(k * AGE_GROUPS + i) * w + c]!;
      const u = (R - at(j)) / (at(j + 1) - at(j));
      if (p.light) expect(Math.abs(Math.exp(Math.log(v(j, 0)) * (1 - u) + Math.log(v(j + 1, 0)) * u) / p.light - 1)).toBeLessThan(0.02);
    });
  });
});

describe('against measurements', () => {
  it('a steady rate shines in the ultraviolet from its last 100 Myr', () => {
    // 100 Myr is where a burst has lost nine tenths of its far ultraviolet (Kennicutt & Evans 2012, SECONDHAND)
    const all = new Float64Array(NB), late = new Float64Array(NB);
    addLight(1, 0, 1e10, 0, all); addLight(1, 0, 1e8, 0, late);
    const f = BAND_NAMES.indexOf('fuv'), k = BAND_NAMES.indexOf('k');
    expect(late[f]! / all[f]!).toBeGreaterThan(0.75); expect(late[f]! / all[f]!).toBeLessThan(0.97);
    expect(late[k]! / all[k]!).toBeLessThan(0.35);
  });
  const now = Array.from({ length: 500 }, (_, i) => galaxy(ask(i, 10 ** (11.7 + 0.0018 * i)))).filter(g => g.stars > 1e10 && g.stars < 1.2e11);
  const quiet = now.filter(g => g.stars > 0 && Math.log10(g.sfr / g.stars) < -11.8), live = now.filter(g => Math.log10(g.sfr / g.stars) > -10.8);
  const bare = (g: typeof now[number]) => mags(g.light.u, g.light.r);
  it('dust-free u-r parts quiet from star-forming galaxies where SDSS parts them', () => {
    // Schawinski et al. (2014), dust-corrected SDSS (SECONDHAND): the green valley lies between -0.75 + 0.25 M and -0.24 + 0.25 M.
    // GAMA's colours from fitted spectra (Bremer et al. 2018) run 0.5 bluer; on that scale our star-forming discs are 0.2 to 0.4 too red.
    expect(quiet.length).toBeGreaterThan(30); expect(live.length).toBeGreaterThan(30);
    const mid = (g: typeof now[number]) => -0.5 + 0.25 * Math.log10(g.stars), blue = (g: typeof now[number]) => -0.75 + 0.25 * Math.log10(g.stars);
    expect(quiet.filter(g => bare(g) > mid(g)).length / quiet.length).toBeGreaterThan(0.85);
    expect(live.filter(g => bare(g) < mid(g)).length / live.length).toBeGreaterThan(0.85);
    expect(median(live.map(g => bare(g) - blue(g)))).toBeLessThan(0);
  });
  it('NUV-r as seen lies on the right side of the green valley, 4 to 5', () => {
    // Salim (2014): not corrected for dust
    expect(median(quiet.map(g => mags(g.seen.nuv, g.seen.r)))).toBeGreaterThan(4.6);
    expect(median(live.map(g => mags(g.seen.nuv, g.seen.r)))).toBeLessThan(4);
  });
  it('young light counts where stars form and early on, and hardly in quiet galaxies', () => {
    const recent = (g: typeof now[number]) => (g.byAge[4]! + g.byAge[NB + 4]!) / g.light.r;
    expect(median(quiet.map(recent))).toBeLessThan(0.03);
    const m = median(live.map(recent)); expect(m).toBeGreaterThan(0.08); expect(m).toBeLessThan(0.4);
    expect(median(Array.from({ length: 60 }, (_, i) => recent(galaxy(ask(i, 1e12, 2)))))).toBeGreaterThan(1.5 * m);
  });
});

describe('places', () => {
  it('older light is less clumped, has drifted on, and is thicker', () => {
    expect(CLUMPED[0]).toBeGreaterThan(0.75); expect(CLUMPED[1]).toBeLessThan(0.6); expect(CLUMPED[2]).toBeLessThan(0.01);
    const f = formation(ask(2)), p = f.at(1.2 * f.galaxy.discScale);
    for (let i = 1; i < 3; i++) { expect(p[i]!.drift).toBeGreaterThanOrEqual(p[i - 1]!.drift); expect(p[i]!.height).toBeGreaterThan(p[i - 1]!.height); }
    // ionised gas marks the edge itself: under a tenth of a radian behind it
    expect(Math.abs(p[0]!.drift)).toBeLessThan(0.15);
    // outside corotation the arm overtakes the stars
    expect(f.at(5 * f.galaxy.discScale)[1]!.drift).toBeLessThanOrEqual(0);
  });
  it('discs are bluer outside', () => {
    let n = 0;
    for (let i = 0; i < 40; i++) {
      const f = formation(ask(i)); if (f.galaxy.sfr < 0.3) { n++; continue; }
      const old = (R: number) => { const p = f.at(R); let s = 0, a = 0; for (const q of p) { s += q.light; a += q.light * q.logAge; } return a / s; };
      n += Number(old(3 * f.galaxy.discScale) <= old(0.3 * f.galaxy.discScale) + 1e-6);
    }
    expect(n / 40).toBeGreaterThan(0.8);
  });
});

describe('far away', () => {
  it('a sprite made from the record alone keeps its light and colour, sharp or blurred', () => {
    for (const mix of [EXPONENTIAL, VAUCOULEURS]) expect(mix.reduce((s, x) => s + x[0], 0)).toBeCloseTo(1, 3);
    for (const z of [0, 2]) for (let i = 0; i < 8; i++) {
      const g = galaxy(ask(i, 10 ** (11 + 0.3 * i), z)), s = sprite(g, 0.6), blur = 3 * g.radius, d = blur / 3;
      BAND_NAMES.forEach((b, q) => expect(s.parts.reduce((t, p) => t + p.light[q]!, 0) / g.seen[b]).toBeCloseTo(1, 9));
      const sum = { g: 0, r: 0 };
      for (let x = -40; x <= 40; x++) for (let y = -40; y <= 40; y++) for (const b of ['g', 'r'] as const) sum[b] += spriteLight(s, b, x * d, y * d, blur) * d * d;
      expect(sum.r / g.seen.r).toBeCloseTo(1, 1.7); expect(mags(sum.g, sum.r) - mags(g.seen.g, g.seen.r)).toBeCloseTo(0, 2);
      for (const p of s.parts) for (const l of p.light) expect(l).toBeGreaterThanOrEqual(0);
    }
  });
  it('half its light lies inside the half-light radius of the record', () => {
    for (let i = 0; i < 12; i++) {
      const g = galaxy(ask(i, 10 ** (11 + 0.25 * i))), s = sprite({ ...g, spheroidAxis: 1 }, 1);
      let inside = 0;
      for (let r = g.radius / 200; r < g.radius; r += g.radius / 100) inside += spriteLight(s, 'i', r, 0) * 2 * Math.PI * r * g.radius / 100;
      expect(inside / g.seen.i).toBeGreaterThan(0.35); expect(inside / g.seen.i).toBeLessThan(0.68);
    }
  });
  it('fits in sixteen floats', () => {
    const out = new Float32Array(SPRITE_FLOATS), g = galaxy(ask(1)), s = sprite(g, 1);
    packSprite(s, ['i', 'r', 'g'], out);
    expect((out[3]! + out[8]! + out[13]!) / g.seen.r).toBeCloseTo(1, 5);
  });
});

describe('what the renderer is handed', () => {
  it('carries light, mass and ages of the record, and survives packing', () => {
    for (const [i, z] of [[1, 0], [2, 0], [3, 2], [4, 4]] as const) {
      const g = galaxy(ask(i, 1.5e12, z)), p = drawnParams(g), a = starAges(p)!;
      expect(p.intrinsicLum1e6LsunR * 1e6 / g.light.r).toBeCloseTo(1, 9);
      expect(a.spheroid.share + a.layers.reduce((s, l) => s + l.share, 0)).toBeCloseTo(1, 9);
      expect(a.layers[0].share * g.light.r / g.byAge[4]!).toBeGreaterThan(0.75);
      expect(packAges(a)).toEqual(p.ages);
      expect(a.layers[3].logAge).toBeGreaterThan(a.layers[2].logAge); expect(p.dust).toBeGreaterThan(0);
    }
  });
  // The scene draws its stars by star-history.ts from mass, bulge and present rate; `ages` is carried, not read.
  it.todo('the scene takes mass and ages of a census galaxy from its record');
  it('young discs hold all their light and end', () => {
    const parts = [{ weight: 2, scale: 0.6 }, { weight: 1, scale: 0.8 }];
    let s = 0;
    for (let r = 0.005; r < 12; r += 0.01) s += mixedDisc(parts, r) * 2 * Math.PI * r * 0.01;
    expect(s).toBeCloseTo(1, 3); expect(mixedDisc(parts, 3.5) / mixedDisc(parts, 1)).toBeLessThan(0.002);
  });
});
