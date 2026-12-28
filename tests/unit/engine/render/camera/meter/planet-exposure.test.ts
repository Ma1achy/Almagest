import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { mat3ToQuat } from '../../../../../../src/core/physics/frames/rotation';
import { subjectOf } from '../../../../../../src/engine/render/camera/meter/subject';
import { expect, it } from 'vitest';
import { band, cd, disc, ground, H, mag, moon, night, read, W, histogram, step, uniform, type Patch } from './planet';

const down: Patch[] = [[.5, cd(1e-4)], [.4, night], [.1, cd(3e-4)]];
const view = { world: 1 };

it('limits both the automatic key and display gain, even for the first light after black', () => {
  const u = uniform(view);
  const zero = histogram([[1,0]],u), s = step(u,zero);
  u[4] = 1-Math.exp(-1/60/.45);
  const lit = histogram(down,u);
  step(u,lit,s);
  expect(s[2]).toBeCloseTo(.01,6);
  expect(s[6]).toBeCloseTo(moon,3);
  const was = [...s];
  step(u,zero,s);
  expect([...s]).toEqual(was);
  for (const light of [1e-12,1e-4,1e-3,.01,1e4,1e12]) {
    const state = read([[1,cd(light)]],view);
    expect(state[2]).toBeGreaterThanOrEqual(.009999);
    expect(state[2]).toBeLessThanOrEqual(1.901e9);
    expect(state[6]).toBeGreaterThanOrEqual(moon*.99999);
    expect(state[6]).toBeLessThanOrEqual(cd(2*1.901e9));
    expect(state[148]).toBeLessThanOrEqual(cd(1.901e9));
  }
  u[4] = 1;
  u[68] = 1;
  expect(step(u,lit)[150]).toBeCloseTo(moon,3);
  u.set([1e8,.001,1,4],52);
  expect(step(u,lit)[148]).toBeCloseTo(1e5,0);
});

it('meters variations inside a stop and counts only incident light towards the stack', () => {
  const a = read([[1,cd(100)]],view), b = read([[1,cd(110)]],view);
  expect(b[6]!/a[6]!).toBeGreaterThan(1.08);
  expect(b[6]!/a[6]!).toBeLessThan(1.1);
  const u = uniform(view);
  u[16] = .02;
  const dark = step(u,histogram([[1,night]],u));
  // source: shot-noise S/N of 40 at the measured stop centre
  const bin = 2 ** (Math.floor(Math.log2(night)) + .5);
  expect(dark[4]).toBe(Math.ceil(40**2/(bin*u[16]!*dark[0]!)));
  const saved = [...dark];
  u[10] = 1;
  step(u,histogram([[1,0]],u),dark);
  expect([...dark]).toEqual(saved);
});

it('does not meter a black disc as a lit subject', () => {
  const cam = { ...defaultCamera(W,H), mode: 'fly' as const, flyPos: [0,0,1] as [number,number,number],
    flyQuat: mat3ToQuat([1,0,0,0,1,0,0,0,1]), fovYDeg: 50 };
  for (const radiusKm of [30,126,6000]) {
    const planet = { eyeKm: [0,0,-9000] as const, radiusKm, shines: false };
    const sun = { eyeKm: [0,0,-1.5e8] as const, radiusKm: 7e5, shines: true };
    expect(subjectOf(cam,[planet,sun],3e16)[3]).toBe(1);
    expect(subjectOf({...cam, aim:[0,0,1-9000/3e16]},[planet,sun],3e16)[3]).toBe(1);
  }
  for (const black of [0, .5, .96]) {
    const v = { world: 1, subject: [800,500,350,25] as [number,number,number,number] };
    const u = uniform(v), space = 1-black;
    const counts = histogram([[black,0,true],[.78*space,.3],[.2*space,mag(20)],[.02*space,800]],u);
    expect(counts[64]).toBe(black*W*H/4);
  }
});

it('moves through the exposure range continuously as the disc grows', () => {
  let previous = 0;
  for (let i=0; i<90; i++) {
    const d = .3*(1000/.3)**(i/89), f = Math.PI*(d/2)**2/(W*H);
    const s = read([[f,ground,true],[(1-f)*.9,.25],[(1-f)*.095,band],[(1-f)*.005,600]],disc(d));
    const white = Math.log2(s[6]!);
    if (i) {
      expect(white-previous).toBeGreaterThan(-.2);
      expect(white-previous).toBeLessThan(2);
    }
    previous = white;
  }
  expect(previous).toBeGreaterThan(Math.log2(ground));
});
