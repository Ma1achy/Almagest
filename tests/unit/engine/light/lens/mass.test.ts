import { expect, it } from 'vitest';
import { galaxyInput } from '../../../../../src/makers/galaxy/physics/galaxy-model';
import { GalaxyPotential } from '../../../../../src/makers/galaxy/physics/potential';
import { G } from '../../../../../src/core/math/dynamics-units';
import { bend, hernquist, nfw, nfwParameters, type Vec } from '../../../../../src/engine/light/lens/mass/fields';
import { clusterMass, composite, galaxyMass, projectedDisc } from '../../../../../src/engine/light/lens/mass/index';
import { local, sigmaCritical, trace } from '../../../../../src/engine/light/lens/mass/planes';
import { PRESETS } from '../../../../../src/makers/galaxy/presets/galaxies';
import { galaxyScale } from '../../../../../src/makers/galaxy/scene/units';

const params = { ...PRESETS.barred, kpcPerUnit: 6, gasFraction: .2 };
const model = new GalaxyPotential(galaxyInput(params));
const { halo } = model;
const l = local(1e6), s = local(2e6);
const critical = sigmaCritical(l,s);

// Independent fixed Simpson rules, including both halves of the line of sight.
function integral(f: (u: number) => number, n = 65536) {
  let sum = f(0)+f(1);
  for (let i = 1; i < n; ++i) sum += (i%2 ? 4 : 2)*f(i/n);
  return sum/(3*n);
}
function column(scale: number, rho: (z: number) => number) {
  return integral(u => {
    const t = Math.PI*(u-.5);
    return Math.PI*scale*rho(scale*Math.tan(t))/Math.cos(t)**2;
  });
}
function relative(actual: number, expected: number, tolerance = 1e-8) {
  expect(Math.abs(actual/expected-1)).toBeLessThan(tolerance);
}

it('checks NFW and bounded Hernquist columns and cylindrical mass independently of the lens kernels', () => {
  const { rs, c200, m200 } = halo;
  const rhoS = m200/(4*Math.PI*rs**3*(Math.log1p(c200)-c200/(1+c200)));
  const field = nfw(nfwParameters(halo));
  relative(field([rs,0]).sigma/critical, 2*rhoS*rs/(3*critical), 1e-14);
  for (const [lens,scale,density,enclosed] of [
    [field,rs,halo.nfwDensity.bind(halo),halo.nfwMass.bind(halo)],
    [hernquist(halo),halo.a,halo.density.bind(halo),halo.enclosedMass.bind(halo)],
  ] as const) {
    for (const x of [.01,.1,1-1e-5,1,1+1e-5,10]) {
      const r = x*scale;
      const sigma = column(r,z => density(Math.hypot(z,r)));
      // Add both polar caps from shells at spherical radius R/sin(t).
      const mass = enclosed(r) + 2*Math.PI**2*r**3*integral(u => {
        if (!u) return 0;
        const t = u*Math.PI/2, c = Math.cos(t), v = Math.sin(t);
        return density(r/v)*c/(v*v*(1+c));
      });
      const mean = mass/(Math.PI*r*r*critical);
      const result = trace([r/l.distance,0],[{depth:l,field:lens}],s);
      relative(result.kappa,sigma/critical);
      relative(result.kappa-result.gamma1,mean);
      relative(lens([r,0]).alpha[0]*r/bend,mass);
    }
  }
  const tiny = 1e-9;
  relative(field([tiny*rs,0]).alpha[0]/(tiny*rs), bend*2*Math.PI*rhoS*rs*(Math.log(2/tiny)-.5));
});

it('snapshots the physical scene once, including separate HI and molecular gravity and only one halo', () => {
  const snapshot = galaxyMass(model,{ sceneKpcPerUnit:galaxyScale(params) });
  expect(snapshot.kpcPerUnit).toBeCloseTo(6, 13);
  expect(() => galaxyMass(model,{sceneKpcPerUnit:5})).toThrow(/anchor/);
  expect(snapshot.components.map(c => c.id)).toEqual(['host/halo','host/bulge','host/stars','host/gas','host/atomic']);
  expect(snapshot.components[0]!.profile).toEqual({kind:'hernquist',mass:halo.mass,a:halo.a});
  const alternate = galaxyMass(model,{halo:'nfw'});
  expect(alternate.version).not.toBe(snapshot.version);
  expect(alternate.components.filter(c => c.matter === 'dark').map(c => c.profile.kind)).toEqual(['nfw']);
  expect(galaxyMass(model).version).toBe(snapshot.version);
  const fit = snapshot.components[2]!.profile;
  if (fit.kind !== 'disc') throw new Error('Missing stellar disc');
  expect(Object.isFrozen(fit.fit.terms[0])).toBe(true);
  const input = galaxyInput(params);
  const baryons = snapshot.components.filter(c => c.matter === 'baryon');
  relative(baryons.reduce((m,c) => m+('mass' in c.profile ? c.profile.mass : 0),0),
    input.stellarMass+model.gas.mass+model.atomic!.mass, 1e-12);
  const p: Vec = [3,1];
  const total = composite(snapshot.components)(p);
  relative(total.sigma,composite(baryons)(p).sigma+hernquist(halo)(p).sigma,1e-12);
  expect(() => composite([...baryons,...baryons])).toThrow(/Duplicate/);
});

it('projects signed MN fits face-on through edge-on, preserving positive columns and total mass', () => {
  for (const disc of [model.stars,model.gas,model.atomic!]) {
    relative(disc.terms.reduce((m,t) => m+t.gm/G,0),disc.mass,1e-13);
    for (const i of [0,Math.PI/3,Math.PI/2]) {
      const lens = projectedDisc(disc,i);
      for (const u of [0,.3,2,6]) {
        const x = u*disc.rd, y = .25*x;
        const sigma = column(disc.rd,t => disc.density(Math.hypot(x,y*Math.cos(i)-t*Math.sin(i)),
          y*Math.sin(i)+t*Math.cos(i)));
        expect(sigma).toBeGreaterThan(0);
        relative(lens([x,y]).sigma,sigma);
      }
    }
    const face = projectedDisc(disc,0);
    const r = 4*disc.rd;
    const enclosed = 2*Math.PI*r*r*integral(u => u*face([r*u,0]).sigma, 128);
    relative(face([r,0]).alpha[0]*r/bend,enclosed,2e-6);
    const far = 1e4*disc.rd;
    relative(face([far,0]).alpha[0]*far/bend,disc.mass,2e-6);
  }
});

it('rotates and translates member fields, budgets a smooth cluster and checks its Hessian', () => {
  const member = galaxyMass(model,{id:'sat',inclination:1,centre:[2,-1],angle:Math.PI/2});
  const p: Vec = [4,2];
  const rotated = composite(member.components)(p);
  const original = composite(galaxyMass(model,{inclination:1}).components)([3,-2]);
  relative(rotated.alpha[0],-original.alpha[1],1e-12);
  relative(rotated.alpha[1],original.alpha[0],1e-12);
  relative(rotated.derivative[1],-original.derivative[1],1e-12);
  const smooth = {id:'cluster',parent:'group',matter:'dark',centre:[0,0],angle:0,inclination:0,a:200} as const;
  const cluster = clusterMass(1e14,smooth,member.components);
  relative(cluster.reduce((m,c) => m+('mass' in c.profile ? c.profile.mass : 0),0),1e14,1e-14);
  expect(() => clusterMass(1,smooth,member.components)).toThrow(/budget/);
  const lens = composite(cluster);
  const { derivative: J, sigma } = lens(p);
  const h = 1e-4;
  for (const j of [0,1] as const) {
    const at = (d: number) => lens([p[0]+(j ? 0 : d),p[1]+(j ? d : 0)]).alpha;
    for (const i of [0,1] as const) relative((at(h)[i]-at(-h)[i])/(2*h),J[2*i+j]!,1e-7);
  }
  relative((J[0]+J[3])/(2*Math.PI*bend),sigma,1e-12);
});
