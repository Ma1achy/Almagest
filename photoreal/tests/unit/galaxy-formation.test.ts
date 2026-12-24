import { describe, expect, it } from 'vitest';
import { ageAt } from '../../src/photometric/census/cosmos';
import { CLUMPED, COLUMNS, formation, formationTable } from '../../src/photometric/census/formation';
import { AGE_GROUPS, galaxy } from '../../src/photometric/census/galaxy';
import { pathOf } from '../../src/photometric/census/population';
import { addLight, BAND_NAMES, NB } from '../../src/photometric/census/starlight';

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
