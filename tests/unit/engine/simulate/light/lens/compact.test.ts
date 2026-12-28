import { expect, it } from 'vitest';
import { criticalImpactM, gravitationalRadiusKpc, kerrBoundary, schwarzschild, shadowAngle } from '../../../../../../src/engine/simulate/light/lens/mass/compact';

it('locates the Schwarzschild shadow, separates capture and resolves winding and the weak tail', () => {
  expect(gravitationalRadiusKpc(1)).toBeCloseTo(4.7854e-17, 21);
  expect(criticalImpactM).toBeCloseTo(5.196152422706632, 14);
  expect(Math.sin(shadowAngle(10))).toBeCloseTo(Math.sqrt(.216), 14);
  expect(schwarzschild(criticalImpactM * (1-1e-9)).status).toBe('captured');
  expect(schwarzschild(criticalImpactM).status).toBe('critical');
  for (const b of [criticalImpactM * (1+1e-9), 10, 1e8]) {
    const ray = schwarzschild(b);
    if (ray.status !== 'escaped') throw new Error('Expected escape');
    expect(ray.closestM).toBeGreaterThan(3);
    expect(ray.closestM / Math.sqrt(1-2/ray.closestM) / b).toBeCloseTo(1, 13);
    if (b < 6) expect(ray.angle).toBeGreaterThan(6*Math.PI);
    if (b === 10) expect(ray.angle).toBeCloseTo(.590395787605827, 12);
    if (b > 10) expect(ray.angle*b/4).toBeCloseTo(1, 7);
  }
});

it('matches spherical photon constants around both Kerr branches and mirrors spin asymmetry', () => {
  for (const a of [0,.5,-.5,.94,-.94]) {
    for (const i of [0,Math.PI/3,Math.PI/2]) {
      const right = kerrBoundary(a,i,0), left = kerrBoundary(a,i,Math.PI);
      if (a && i) expect((right.x + left.x)*Math.sign(a)).toBeGreaterThan(1);
      for (let k = 0; k < 64; ++k) {
        const phi = Math.PI*k/32;
        const { x,y,orbitM: r } = kerrBoundary(a,i,phi);
        const mirror = kerrBoundary(-a,i,Math.PI-phi);
        expect(mirror.x).toBeCloseTo(-x, 11);
        expect(mirror.y).toBeCloseTo(y, 11);
        if (!a) expect(Math.hypot(x,y)).toBeCloseTo(criticalImpactM, 12);
        else {
          const delta = r*r-2*r+a*a;
          const xi = (r*r+a*a-2*r*delta/(r-1))/a;
          const eta = 4*r*r*delta/(r-1)**2 - (xi-a)**2;
          expect(r).toBeGreaterThan(1+Math.sqrt(1-a*a));
          expect(xi).toBeCloseTo(-x*Math.sin(i), 11);
          expect(y*y).toBeCloseTo(eta+(a*a-x*x)*Math.cos(i)**2, 10);
          if (!i) expect(Math.hypot(x,y)).toBeCloseTo(right.x, 12);
        }
      }
    }
  }
});
