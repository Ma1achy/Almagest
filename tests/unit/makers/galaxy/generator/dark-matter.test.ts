import { describe, expect, it } from 'vitest';
import { bodyColumn, bodyDensity, body, enclosedOf, galaxyHalo, haloDensity, haloPotential, haloSpeedSquared, massOf, termColumn,
  termPotential, termSpeedSquared, type Vec3 } from '../../../../../src/makers/galaxy/physics/dark-matter';
import { G } from '../../../../../src/core/math/dynamics-units';
import { ContractedHalo, GalaxyPotential } from '../../../../../src/makers/galaxy/physics/potential';
import { galaxyInput } from '../../../../../src/makers/galaxy/physics/galaxy-model';
import { findScenario } from '../../../engine/views/measured';

const mwBaryons = (r: number) => {
  const x = r/2.6, g = r/6;
  return 4.2e10*(1-(1+x)*Math.exp(-x))+1.2e10*(r/(r+.5))**2+1.1e10*(1-(1+g)*Math.exp(-g));
};
export const mw = galaxyHalo(1e12, 9.4, mwBaryons);
const axes = (n: Vec3): Vec3[] => {
  const l = Math.hypot(...n), z = n.map(x => x/l) as Vec3, a: Vec3 = Math.abs(z[2]) < .9 ? [0, 0, 1] : [1, 0, 0];
  const x0: Vec3 = [a[1]*z[2]-a[2]*z[1], a[2]*z[0]-a[0]*z[2], a[0]*z[1]-a[1]*z[0]], k = Math.hypot(...x0), x = x0.map(v => v/k) as Vec3;
  return [x, [z[1]*x[2]-z[2]*x[1], z[2]*x[0]-z[0]*x[2], z[0]*x[1]-z[1]*x[0]], z];
};

function numeric(f: (t: number) => number, near: number, reach: number) {
  // Sinh steps about the closest approach resolve the centre and the far edge.
  const h = .002, lim = Math.asinh(reach);
  let sum = 0;
  const lo = Math.asinh(Math.max(-near, -reach)), n = Math.ceil((lim-lo)/h), d = (lim-lo)/n;
  for (let i = 0; i <= n; i++) { const u = lo+i*d; sum += (i === 0 || i === n ? 1 : i%2 ? 4 : 2)*f(near+Math.sinh(u))*Math.cosh(u); }
  return sum*d/3;
}

describe('dark matter column', () => {
  const inner = body([3, -2, 1], mw.terms.slice(0, mw.split), axes([.1, .2, 1]), mw.inner);
  const outer = body([3, -2, 1], mw.terms.slice(mw.split), axes([.4, .1, 1]), mw.outer);
  const cases: [string, Vec3, Vec3][] = [
    ['from 500 kpc, off centre', [500, 40, 30], [-1, -.05, -.07]],
    ['from 100 kpc through the centre', [60, 60, 50], [-57, -62, -49]],
    ['from the Sun, inwards', [8.2, 0, .02], [-1, .1, .05]],
    ['from the Sun, outwards', [8.2, 0, .02], [1, .3, .4]],
    ['from the Sun, sideways', [8.2, 0, .02], [0, 1, 0]],
  ];
  it.each(cases)('matches a numerical integral to 1e-3 %s', (_, eye, d) => {
    const l = Math.hypot(...d), dir = d.map(x => x/l) as Vec3;
    const near = Math.max(0, -[0, 1, 2].reduce((a, i) => a+(eye[i]!-inner.centre[i]!)*dir[i]!, 0));
    for (const b of [inner, outer]) {
      const sum = numeric(t => bodyDensity(b, eye.map((x, i) => x+t*dir[i]!) as Vec3), near, 1e6);
      expect(bodyColumn(b, eye, dir)/sum).toBeCloseTo(1, 4);
      expect(Math.abs(bodyColumn(b, eye, dir)/sum-1)).toBeLessThan(1e-3);
    }
  });
  it('adds segments and halves', () => {
    const t = { w: 3, s: 2 };
    expect(termColumn(t, 1, -5, 2)+termColumn(t, 1, 2, 9)).toBeCloseTo(termColumn(t, 1, -5, 9), 12);
    expect(termColumn(t, 1, -Infinity, Infinity)).toBeCloseTo(3/2/5**1.5, 12);
  });
  it('conserves mass over the sky plane', () => {
    let sum = 0;
    const h = .01;
    for (let u = -9; u < 12; u += h) for (let k = 0; k < 24; k++) {
      const r = Math.exp(u), a = 2*Math.PI*k/24;
      sum += r*r*h*2*Math.PI/24*(bodyColumn(inner, [3+r*Math.cos(a), -2+r*Math.sin(a), 1e7], [0, 0, -1])
        +bodyColumn(outer, [3+r*Math.cos(a), -2+r*Math.sin(a), 1e7], [0, 0, -1]));
    }
    expect(sum/massOf(mw.terms)).toBeCloseTo(1, 2);
  });
});

describe('halo of a Milky Way', () => {
  it('holds its mass at R200 and stays positive', () => {
    const h = galaxyHalo(1e12, 9.4);
    expect(enclosedOf(h.terms, h.shape.r200)/(.843e12)).toBeCloseTo(1, 1);
    for (const g of [h, mw, galaxyHalo(1e10, 14), galaxyHalo(6e14, 5)])
      for (let r = 1e-3; r < 1e5; r *= 1.2) for (const z of [0, r]) expect(haloDensity(g, r, z)).toBeGreaterThan(0);
  });
  it('gives the measured speed and local density', () => {
    const v = (r: number) => Math.sqrt(haloSpeedSquared(mw, r));
    expect(v(8.2)).toBeGreaterThan(150);
    expect(v(8.2)).toBeLessThan(190);
    const gev = haloDensity(mw, 8.2)*1e-9*37.5;
    expect(gev).toBeGreaterThan(.3);
    expect(gev).toBeLessThan(.6);
  });
  it('is contracted by its stars and gas', () => {
    expect(enclosedOf(mw.terms, 8)/enclosedOf(galaxyHalo(1e12, 9.4).terms, 8)).toBeGreaterThan(1.2);
  });
});

describe('gravity of flattened terms', () => {
  const t = { w: 1e12, s: 5 };
  it('is Newtonian when round and far away', () => {
    expect(termSpeedSquared(t, 7)/(G*enclosedOf([t], 7)/7)).toBeCloseTo(1, 12);
    expect(termPotential(t, 3000, 4000, .7)/(-G*massOf([t])/5000)).toBeCloseTo(1, 2);
  });
  it('is the slope of the potential, whose Laplacian is the density', () => {
    for (const q of [1, .72]) for (const R of [2, 9, 40]) {
      const h = 1e-2*R, P = (x: number, z: number) => termPotential(t, x, z, q);
      expect((P(R+h, 0)-P(R-h, 0))/(2*h)*R/termSpeedSquared(t, R, q)).toBeCloseTo(1, 3);
      const z = .6*R, lap = (P(R+h, z)+P(R-h, z)-2*P(R, z))/h**2+(P(R+h, z)-P(R-h, z))/(2*h*R)+(P(R, z+h)+P(R, z-h)-2*P(R, z))/h**2;
      const rho = t.w/(Math.PI*(t.s**2+R*R+z*z/(q*q))**2)/q;
      expect(lap/(4*Math.PI*G*rho)).toBeCloseTo(1, 2);
    }
  });
  it('closes the halo sum too', () => {
    const R = 12, h = .1;
    expect((haloPotential(mw, R+h, 0)-haloPotential(mw, R-h, 0))/(2*h)*R/haloSpeedSquared(mw, R)).toBeCloseTo(1, 2);
  });
});

describe('rotation curve', () => {
  const params = findScenario('milky_way').params;
  const old = new GalaxyPotential(galaxyInput(params, true));
  const now = new GalaxyPotential(galaxyInput({ ...params, haloModel: 'contracted' }, true));
  it('follows the measured Milky Way and leaves the default alone', () => {
    // Eilers et al. 2019: 229.0 - 1.7 (R - 8.122) km/s from 5 to 25 kpc, systematic 2 to 5 %.
    for (const r of [6, 8.2, 12, 16, 20, 24]) expect(Math.abs(now.circularSpeed(r)/(229-1.7*(r-8.122))-1)).toBeLessThan(.05);
    expect(old.halo).not.toBeInstanceOf(ContractedHalo);
    expect(now.rd).toBe(old.rd);
  });
  it('fills the tables from the same halo', () => {
    for (const r of [3, 8.2, 14]) expect(now.sample('vc', r)/now.circularSpeed(r)).toBeCloseTo(1, 3);
    expect(now.sample('nuZ', 8.2)).toBeGreaterThan(old.sample('nuZ', 8.2));
    expect(Number.isFinite(now.halo.sigma(8.2))).toBe(true);
  });
});
