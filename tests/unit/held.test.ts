/** What is held on the graphics card at its highest, moves included, 400x250. A larger picture adds its planes and more pages of ground. Clouds are not counted here: they are made in a worker. */
import { expect, it, vi } from 'vitest';
import { listed, mb, page } from './held';
import { INITIAL_SCENARIO } from '../../src/engine/config';
import { twoSuns } from '../../src/engine/body/scene';
import { STORE } from '../../src/core/cube';
import type { Page as Ground } from '../../src/kinds/planet/land/page';
import { place, unit } from '../body/poses';
import { galaxyScale } from '../../src/makers/galaxy/scene/units';
import type { V3 } from '../../src/core/sunlight';

type Page = Awaited<ReturnType<typeof page>>;
const held = ({ memory }: Page, label: string) => mb(memory.byLabel().find(x => x.label === label)?.bytes ?? 0);
/** The scene is there, every name says what it is, and nothing went wrong on the way. */
const sound = (p: Page) => {
  expect(held(p, 'points')).toBeGreaterThan(10);
  expect(held(p, 'field spectra')).toBeGreaterThan(0);
  expect(held(p, 'sources')).toBe(0);
  expect(p.renderer.gpu.faults.log).toEqual([]);
  const { resources } = p.renderer as unknown as { resources: { dustVolume: { vt?: { trouble: string | null } } } };
  expect(resources.dustVolume.vt?.trouble ?? null, 'the scene of the brick tree was built').toBeNull();
  for (const { label } of p.memory.byLabel()) expect(label).toMatch(/[a-z]/);
};

it.each([[INITIAL_SCENARIO, 230], ['merger', 330]] as const)('%s', async (scenario, most) => {
  const p = await page(400, 250, scenario);
  await p.draw(3); await p.still(300);
  const eye = { ...p.session.camera };
  await p.draw(60, i => { p.session.camera.zoom = eye.zoom * 1.05 ** i; p.session.camera.azDeg = eye.azDeg + i; p.session.camera.inclDeg = eye.inclDeg + 0.3 * i; });
  await p.still(300);
  console.log(scenario, 'at rest', mb(p.memory.liveBytes), 'highest', mb(p.memory.peakBytes), '\n' + listed(p.memory, 12));
  sound(p); expect(mb(p.memory.peakBytes)).toBeLessThan(most);
}, 300_000);

it('a planet from low orbit, along it, away to the galaxy and back', async () => {
  const p = await page(400, 250, INITIAL_SCENARIO), s = p.session, scene = twoSuns();
  const start = { ...s.camera }, body = (p.renderer as unknown as { resources: { body: { makePage: unknown; scene: unknown } } }).resources.body, n = STORE * STORE;
  // Level ground, made at once: a page takes as much room whatever is on it.
  const level: Ground = { height: new Float32Array(2 * n), share: new Uint8Array(4 * n), state: new Uint8Array(4 * n), cover: new Uint8Array(4 * n), horizon: new Int8Array(0), midM: 0, lowM: -1, highM: 1, steepest: 0.1, names: [0, 1, 2, 3, 4], rest: new Float32Array(8) };
  body.makePage = () => level;
  const ball = scene.spheres.find(x => x.land)!, sun = scene.spheres[0]!, noon = unit(sun.position.map((x, i) => x - ball.position[i]!) as V3), east = unit([-noon[1], noon[0], 0]);
  /** 400 km over the ground, so many radians on from noon. */
  const orbit = (a: number) => {
    const up = noon.map((x, i) => x * Math.cos(a) + east[i]! * Math.sin(a)) as V3, on = noon.map((x, i) => east[i]! * Math.cos(a) - x * Math.sin(a)) as V3;
    s.setCameraMode('fly'); s.setBodies(scene);
    Object.assign(s.camera, place(scene, galaxyScale(s.params), ball.position.map((x, i) => x + up[i]! * (ball.radiusM + 4e5)) as V3, unit(on.map((x, i) => x - 0.35 * up[i]!) as V3), up, 60));
  };
  await p.draw(3); await p.still(300);
  orbit(0);
  // Its code and shaders come first: files that are read and joined together, on a full machine for longer than a hundred pictures.
  for (const from = performance.now(); performance.now() - from < 120_000 && !body.scene;) await p.draw(1);
  expect(body.scene).toBeTruthy(); await p.still(300);
  const rest = mb(p.memory.liveBytes);
  await p.draw(40, i => orbit(0.01 * i)); await p.still(300);
  console.log('planet at rest', rest, 'highest', mb(p.memory.peakBytes), '\n' + listed(p.memory, 20));
  sound(p); expect(mb(p.memory.peakBytes)).toBeLessThan(330);
  expect(held(p, 'ground height')).toBeGreaterThan(16);
  // Away: the ground stays for a while, for one who turns back, and goes then.
  s.setBodies(null); s.setCameraMode('orbit'); Object.assign(s.camera, start); await p.draw(5);
  expect(held(p, 'ground height')).toBeGreaterThan(16);
  const now = performance.now.bind(performance), later = vi.spyOn(performance, 'now').mockImplementation(() => now() + 31_000);
  await p.draw(5); expect(held(p, 'ground height')).toBeLessThan(0.1);
  orbit(0.4); await p.draw(3); await p.still(300);
  expect(held(p, 'ground height')).toBeGreaterThan(16);
  later.mockRestore();
  console.log('back', mb(p.memory.liveBytes), 'highest', mb(p.memory.peakBytes));
  sound(p); expect(mb(p.memory.peakBytes)).toBeLessThan(330);
}, 600_000);
