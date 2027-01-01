import { expect, it } from 'vitest';
import { faceOf } from '../../../../../../../src/core/math/geometry/cube';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import type { PageMaker } from '../../../../../../../src/kinds/land/planet/land/page/maker';
import type { PageName } from '../../../../../../../src/kinds/land/planet/land/page/table';
import { FlatGround, type Patch, SIDE } from '../../../../../../../src/session/things/ground';
import { type Height, patchFrom, rough, key, picture, over, settled, breathe, PLACES } from '../ground/under';
import { tops } from '../ground/tops';

it('shows each finer patch as soon as it is there: one that is late holds back its own ground alone', async () => {
  const R = 1e6, hills = rough(R), height: Height = (face, level, u, v) => .02 * hills(face, level, u, v), view = over([1, .2, .1], 3000, R);
  // source: 3a425914b, an eye at rest asks for finer ground all over, and rests only when nothing is late; one whose lens moves by a hair does not rest, so what changes here is what came
  const lenses = [view, { ...view, focalPx: view.focalPx * (1 + 1e-9) }];
  let frame = 0;
  const shown = (ground: FlatGround) => picture(ground, lenses[frame++ % 2]!);
  const first = settled(height, R, view, () => false), whole = { drawn: shown(first.ground) };
  for (let k = 0; k < 4; k++) whole.drawn = shown(first.ground);
  const seen = tops(whole.drawn, view, R);
  first.ground.close();
  const share = (name: PageName) => tops(new Map([[key(name), { name, points: [] }]]), view, R).filter(level => level >= 0).length / seen.length;
  const back = view.axes[2], e = view.eye.map(x => x * 1000), way = back.map(x => -x), b = way.reduce((s, x, i) => s + x * e[i]!, 0);
  const hit = e.map((x, i) => x + way[i]! * (-b - Math.sqrt(b * b - e.reduce((s, x) => s + x * x, 0) + R * R))) as Vec3, f = faceOf(hit);
  let worst = 0, held = 0;
  for (let level = 2; level <= 9; level++) {
    const i = Math.floor((f.u + 1) / 2 * 2 ** (level - 1)), j = Math.floor((f.v + 1) / 2 * 2 ** (level - 1));
    const family = [0, 1, 2, 3].map(q => ({ ball: 0, face: f.face, level, i: 2 * i + (q & 1), j: 2 * j + (q >> 1) }));
    const late = family.reduce((a, b) => share(b) < share(a) ? b : a);
    if (share(late) > .03 || !whole.drawn.has(key(late))) continue;
    held++;
    let wait = true;
    const waiting: (() => void)[] = [];
    const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => {
      const tell = () => done(patchFrom(height, job as unknown as PageName), 0);
      if (wait && key(job as unknown as PageName) === key(late)) waiting.push(tell); else tell();
    } } as PageMaker<Patch>);
    let drawn = shown(ground);
    for (let k = 0; k < 60; k++) drawn = shown(ground);
    wait = false;
    for (const tell of waiting.splice(0)) tell();
    let was = tops(drawn, view, R);
    for (let k = 0; k < 30; k++) {
      const now = tops(shown(ground), view, R);
      worst = Math.max(worst, now.filter((l, n) => l !== was[n]).length / now.length);
      was = now;
    }
    ground.close();
    await breathe();
  }
  console.log('Held back', held, 'and at most this much of the picture changed as they came', worst);
  expect(held).toBeGreaterThan(2);
  expect(worst).toBeLessThan(.05);
});

it('asks for the ground under the feet before any that only has its middle nearer', () => {
  const R = 1e6, height = rough(R), view = over([1, .9, .2], 3000, R), { ground: whole, drawn } = settled(height, R, view, () => false);
  whole.close();
  const under = faceOf(view.eye as Vec3);
  const level = 6, asked: PageName[] = [];
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => {
    const name = job as unknown as PageName;
    if (name.level === level) asked.push(name); else done(patchFrom(height, name), 0);
  } } as PageMaker<Patch>);
  for (let k = 0; k < 40; k++) picture(ground, view);
  expect(drawn.size).toBeGreaterThan(100);
  expect(asked.length).toBeGreaterThan(8);
  const n = 2 ** level;
  expect(asked[0]).toMatchObject({ face: under.face, i: Math.floor((under.u + 1) / 2 * n), j: Math.floor((under.v + 1) / 2 * n) });
  ground.close();
});

it('leaves the true heights to whoever stands on them, and sinks nothing that stands alone', () => {
  const R = 1e5, height = rough(R);
  const { ground, drawn } = settled(height, R, over(PLACES[0]!, 300, R), () => false);
  const fine = [...drawn.values()].filter(d => d.name.level && !drawn.has(key({ ...d.name, level: d.name.level + 1, i: 2 * d.name.i, j: 2 * d.name.j })));
  expect(fine.length).toBeGreaterThan(20);
  for (const { name, points } of fine) {
    const children = [0, 1, 2, 3].some(q => drawn.has(key({ ...name, level: name.level + 1, i: 2 * name.i + (q & 1), j: 2 * name.j + (q >> 1) })));
    if (children) continue;
    const patch = patchFrom(height, name);
    points.forEach((p, n) => { if ([n % (SIDE + 1), Math.floor(n / (SIDE + 1))].every(k => k > 0 && k < SIDE)) expect(Math.hypot(...p)).toBeCloseTo(R + patch.heightM[n]!, 3); });
  }
  ground.close();
});
