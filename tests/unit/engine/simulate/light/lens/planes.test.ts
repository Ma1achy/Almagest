import { lensingDistanceRatioEta } from '../../../../../../src/engine/render/light/lens/lensing';
import { expect, it } from 'vitest';
import { bend, pointMass, sis, type Lens, type Vec } from '../../../../../../src/engine/simulate/light/lens/mass/fields';
import {
  efficiency, images, local, pointEinstein, sisEinstein, survey, trace,
} from '../../../../../../src/engine/simulate/light/lens/mass/planes';
import { defaultCosmology } from '../../../../../../src/core/physics/cosmology';
import { ARCSEC_PER_RAD } from '../../../../../../src/makers/cosmos/galaxy/scene/units';

const cosmos = defaultCosmology();

const l = local(1e6), s = local(2e6);
const mass = 1e11;
it('uses physical angular diameter distances and excludes foreground and coincident emitters', () => {
  const lens = survey(.3), source = survey(1);
  expect(lens.distance).toBeCloseTo(1000*cosmos.luminosityDistanceMpc(.3)/1.3**2, 8);
  expect(efficiency(lens,source)).toBeCloseTo(1-1.3*lens.distance/(2*source.distance), 14);
  for (const depth of [local(1),l]) {
    expect(pointEinstein(mass,l,depth)).toBe(0);
    expect(sisEinstein(200,l,depth)).toBe(0);
    expect(trace([0,0],[{ depth:l, field:pointMass(mass) }],depth).beta).toEqual([0,0]);
  }
  const off = trace([0,0],[{ depth:l, field:pointMass(0) }],s);
  expect(off.A).toEqual([1,0,0,1]);
  expect(off.mu).toBe(1);
});

it('recovers SIS and point image positions, parity and signed flux from the forward Jacobian', () => {
  const b = sisEinstein(200,l,s), e = pointEinstein(mass,l,s);
  expect(b*ARCSEC_PER_RAD).toBeCloseTo(.577, 3);
  expect(b/sisEinstein(200,l,local(4e6))).toBeCloseTo(2/3, 14);
  expect(e).toBeCloseTo(Math.sqrt(4*4.30091e-6*mass/299792.458**2/2e6), 17);
  for (const [kind,r,field] of [['sis',b,sis(200)],['point',e,pointMass(mass)]] as const) {
    const planes = [{ depth:l, field }];
    expect(images(kind,0,r).ring).toBe(r);
    const ring = trace([.6*r,.8*r],planes,s);
    expect(Math.hypot(...ring.beta)/r).toBeLessThan(1e-14);
    expect(Math.abs(1/ring.mu)).toBeLessThan(1e-14);
    for (const u of [-2,-.3,.5,1,2]) {
      const roots = images(kind,u*r,r).images;
      expect(roots.length).toBe(kind === 'sis' && Math.abs(u) >= 1 ? 1 : 2);
      for (const [i,{theta,mu}] of roots.entries()) {
        const result = trace([theta,0],planes,s);
        expect(result.beta[0]/r).toBeCloseTo(u, 12);
        expect(result.mu).toBeCloseTo(mu, 12);
        if (kind === 'sis') expect(theta/r).toBeCloseTo(u + (i ? -1 : 1)*Math.sign(u), 13);
        else expect(result.kappa).toBeCloseTo(0, 13);
      }
    }
  }
  const [outer,inner] = images('point',e,e).images;
  expect(outer!.theta/e).toBeCloseTo(1.618034, 6);
  expect(inner!.theta/e).toBeCloseTo(-.618034, 6);
  expect(outer!.mu).toBeCloseTo(1.170820, 6);
  expect(inner!.mu).toBeCloseTo(-.170820, 6);
  expect(outer!.mu + inner!.mu).toBeCloseTo(1, 14);
  const centroid = (outer!.theta*outer!.mu-inner!.theta*inner!.mu)/(outer!.mu-inner!.mu);
  expect(centroid/e).toBeCloseTo(4/3, 13);
});

it('drifts to displaced planes, including coupling, swap, collapse and the weak Born limit', () => {
  const theta: Vec = [4e-6,2e-6];
  const offset = (x: number, m = mass): Lens => ([u,v]) => pointMass(m)([u-x,v]);
  const pair = (x: number, y: number, m = mass) =>
    [{depth:l,field:offset(x,m)}, {depth:s,field:offset(y,m)}];
  for (const [first,second] of [[1,-2],[-2,1]] as const) {
    const planes = pair(first,second);
    for (const distance of [3e6,5e6]) {
      const source = local(distance);
      const result = trace(theta,planes,source);
      let x = 0, y = 0, vx = theta[0], vy = theta[1];
      for (const centre of [first,second]) {
        x += 1e6*vx;
        y += 1e6*vy;
        const strength = bend*mass/((x-centre)**2+y*y);
        vx -= strength*(x-centre);
        vy -= strength*y;
      }
      expect(result.beta[0]).toBeCloseTo((x+(distance-2e6)*vx)/distance, 18);
      expect(result.beta[1]).toBeCloseTo((y+(distance-2e6)*vy)/distance, 18);
      expect(Math.abs(result.rotation)).toBeGreaterThan(1e-5);
      for (const j of [0,1] as const) {
        const h = 1e-11;
        const step = (d: number) => trace([theta[0]+(j ? 0 : d),theta[1]+(j ? d : 0)],planes,source).beta;
        const plus = step(h), minus = step(-h);
        for (const i of [0,1] as const) {
          expect((plus[i]-minus[i])/(2*h)).toBeCloseTo(result.A[2*i+j]!, 8);
        }
      }
    }
  }
  const far = local(4e6);
  const first = pair(1,-2)[0]!;
  expect(trace(theta,[first,{depth:s,field:pointMass(0)}],far)).toEqual(trace(theta,[first],far));
  const collapsed = pair(1,-2).map(p => ({ ...p, depth:l }));
  expect(trace(theta,collapsed,far)).toEqual(trace(theta,collapsed,far,true));
  const error = (m: number) => {
    const p = pair(1,-2,m);
    return Math.abs(trace(theta,p,far).beta[0]-trace(theta,p,far,true).beta[0]);
  };
  expect(error(mass)).toBeGreaterThan(1e-9);
  expect(error(mass/1000)).toBeLessThan(2e-6*error(mass));
});

it('maps an aligned uniform source disc to the expected annulus for both profiles', () => {
  for (const kind of ['point','sis'] as const) {
    const r = kind === 'point' ? pointEinstein(mass,l,s) : sisEinstein(200,l,s);
    for (const u of [.01,.25]) {
      const [outer,inner] = images(kind,u*r,r).images;
      const areaRatio = (outer!.theta**2-inner!.theta**2)/(u*r)**2;
      const expected = kind === 'point' ? Math.hypot(2,u)/u : 4/u;
      expect(areaRatio/expected).toBeCloseTo(1, 12);
    }
  }
});

it('hands the same distance ratio to the strong lens, bounded for the displayed rings', () => {
  for (const [lens, source] of [[.2, 1], [1, 3], [3, 10], [1, 1100]] as const) {
    expect(lensingDistanceRatioEta(lens, source)).toBeCloseTo(efficiency(survey(lens), survey(source)), 13);
  }
  expect(lensingDistanceRatioEta(1, 1)).toBe(.05);
  expect(lensingDistanceRatioEta(0, 10)).toBe(.98);
});
