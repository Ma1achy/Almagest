import { defaultCamera, mat3ToQuat } from '../../src/core/camera';
import { subjectOf } from '../../src/engine/camera/meter-subject';
import { worldShare } from '../../src/engine/camera/observe/scene-exposure';
import { expect, it } from 'vitest';
import { band, cd, disc, ground, H, levels, mag, moon, night, read, W, F, histogram, step, uniform, type Patch } from './planet-meter';

const sea = cd(2500), cloud = cd(24000), rock = cd(4e-4), bright = mag(19.5);
const day: Patch[] = [[.15, cloud], [.35, ground], [.15, sea], [.30, .25], [.048, band], [.002, cd(.2)]];
const stars: Patch[] = [[.42, night], [.10, rock], [.36, .25], [.08, band], [.035, bright], [.005, 600]];
const down: Patch[] = [[.5, cd(1e-4)], [.4, night], [.1, cd(3e-4)]];
const full: Patch[] = [[.2, .6*moon], [.25, moon], [.1, 1.4*moon], [.39, .4], [.055, band], [.005, 1800]];
const space: Patch[] = [[.96, .004], [.038, .02], [.002, 400]];
// film-exposure.test.ts, spiral outside
const spiral: Patch[] = [[.01, mag(18.5)], [.04, band], [.15, mag(22)], [.2, mag(23.5)], [.25, mag(25.5)], [.35, mag(28.5)]];

const view = { world: 1 };
const plain = (patches: Patch[]) => levels(read(patches, view), patches.map(p => p[1]), view);

it('holds daylight and keeps lit ground, stars and the Milky Way distinct at night', () => {
  // Original shader, same flat patches, display values on a 0–255 scale.
  const before = { day: [199.571,143.157,56.142], night: [85.957,153.885,19.123,188.851,229.005,255],
    down: [122.726,151.914,196.356], moon: [115.688,152.353,175.368] };
  const sun = plain(day);
  before.day.forEach((old,i) => expect(sun[i]! / old).toBeCloseTo(1,3));
  expect(sun[4]).toBeLessThan(1);
  expect(sun[5]).toBeLessThan(2);
  const st = read(stars,view), sky = levels(st,stars.map(p=>p[1]),view);
  expect(st[146]).toBe(0);
  expect(sky[0]).toBeGreaterThan(2);
  expect(sky[0]).toBeLessThan(before.night[0]! / 5);
  expect(sky[1]).toBeGreaterThan(sky[0]!);
  expect(sky[1]).toBeLessThan(45);
  expect(sky[3]).toBeGreaterThan(4*sky[0]!);
  expect(sky[4]).toBeGreaterThan(85);
  expect(sky[5]).toBeGreaterThan(225);
  const dark = plain(down);
  expect(dark[0]).toBeGreaterThan(2);
  expect(dark[1]).toBeLessThan(25);
  dark.forEach((v,i) => expect(v).toBeLessThan(before.down[i]! / 6));
  const lunar = plain(full);
  expect(read(full,view)[146]).toBe(0);
  expect(lunar[1]).toBeGreaterThan(50);
  expect(lunar[1]).toBeLessThan(before.moon[1]! / 2);
  expect(lunar[2]).toBeLessThan(115);
  expect(lunar[5]).toBeGreaterThan(220);
});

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
  // S/N 40 with shot noise alone, using the measured stop's centre.
  const bin = 2 ** (Math.floor(Math.log2(night)) + .5);
  expect(dark[4]).toBe(Math.ceil(40**2/(bin*u[16]!*dark[0]!)));
  const saved = [...dark];
  u[10] = 1;
  step(u,histogram([[1,0]],u),dark);
  expect([...dark]).toEqual(saved);
});

it('keeps the deep sky dark, with or without a nearby system', () => {
  // Original blank sky, wisp, star.
  for (const [wide, before] of [[true,[43.793,190.248,253.711]], [false,[67.366,206.593,253.688]]] as const) {
    const now = levels(read(space,{wide}),space.map(p=>p[1]),{wide});
    expect(now[0]).toBeLessThan(2);
    expect(now[1]).toBeLessThan(4);
    expect(now[1]).toBeLessThan(.03*before[1]);
    expect(now[2]).toBeGreaterThan(.95*before[2]);
  }
});

// Baselines from the unmodified shaders, white and stretch followed by sRGB levels.
const external = {
  gallery: [76.10925,47.99567,215.59727,147.92856,80.30054,28.49574,2.43135,.00419],
  eye: [95.13657,51.00698,205.04221,146.78063,82.88092,32.68578,3.97757,.01762],
  signature: [83.72018,44.99603,207.6992,136.07013,67.55199,20.28755,1.1918,.00134],
};
it.each(['gallery','eye','signature'] as const)('keeps every outside spiral level within 2 percent in %s', look => {
  const v = {wide:false,look}, s = read(spiral,v);
  const now = [s[6]!,s[7]!,...levels(s,spiral.map(p=>p[1]),v)];
  now.forEach((x,i) => expect(Math.abs(x/external[look][i]!-1)).toBeLessThan(.02));
  now.slice(2).forEach((x,i) => expect(Math.abs(x-external[look][i+2]!)/255).toBeLessThan(.01));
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
  const sky = (black: number) => {
    const v = { world: 1, subject: [800,500,350,25] as [number,number,number,number] };
    const u = uniform(v), space = 1-black;
    const counts = histogram([[black,0,true],[.78*space,.3],[.2*space,mag(20)],[.02*space,800]],u);
    expect(counts[64]).toBe(black*W*H/4);
    return levels(step(u,counts),[mag(20),800],v);
  };
  const open = sky(0), half = sky(.5), crescent = sky(.96);
  expect(Math.abs(half[0]!-open[0]!)).toBeLessThan(4);
  expect(Math.abs(crescent[0]!-open[0]!)).toBeLessThan(8);
  expect(crescent[1]).toBeGreaterThan(225);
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

it('eases on the way in and recovers after turning into space in low orbit', () => {
  const sky: Patch[] = [[.9,.25],[.095,band],[.005,800]];
  const land: Patch[] = [[.55,ground],[.445,.25],[.005,800]];
  const s = read(sky,{world:0});
  const old = levels(s,[band,1500],view);
  expect(old[1]).toBeGreaterThan(220);
  const empty = new Uint32Array(256);
  const pan = (patches: Patch[], world: number, frames: number) => {
    const u = uniform({world}), counts = histogram(patches,u);
    u[4] = 1-Math.exp(-1/60/.45);
    let previous = levels(s,[1500],view)[0]!;
    for (let i=0; i<frames; i++) {
      const before = [s[2]!,s[6]!,s[148]!];
      step(u,i===0 ? counts : empty,s);
      [s[2]!,s[6]!,s[148]!].forEach((x,k) => {
        const ev = Math.log2(x/before[k]!);
        expect(Math.abs(ev)).toBeLessThan(.25);
        expect(world ? ev : -ev).toBeGreaterThanOrEqual(-.0001);
      });
      const star = levels(s,[1500],view)[0]!;
      expect(Math.abs(star-previous)).toBeLessThan(12);
      previous = star;
      if (world && i===5) expect(levels(s,[1.5e5],view)[0]).toBeGreaterThan(180);
    }
  };
  pan(land,1,180);
  expect(levels(s,[1500],view)[0]).toBeLessThan(5);
  expect(levels(s,[ground],view)[0]).toBeGreaterThan(140);
  const off = 2.2;
  const away = worldShare([{eyeKm:[6120*Math.sin(off),0,-6120*Math.cos(off)],radiusKm:6000}],
    Math.atan(Math.hypot(W,H)/2/F),2*Math.atan(H/2/F));
  expect(away).toBe(0);
  pan(sky,away,210);
  expect(levels(s,[1500],view)[0]).toBeGreaterThan(225);
  expect(levels(s,[band],view)[0]).toBeGreaterThan(.8*old[0]!);
  pan(sky,0,90);
  expect(s[146]).toBe(0);
  expect(levels(s,[band],view)[0]!/old[0]!).toBeCloseTo(1,1);
},60000);
