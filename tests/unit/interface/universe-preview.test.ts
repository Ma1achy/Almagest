import { expect, it, vi } from 'vitest';
import { rig } from './rig';
import { UniversePage, READY } from '../../../src/ui/universe-page';
import { readCode, universeCode } from '../../../src/ui/universe-code';
import { STARTING, fromFile, toFile } from '../../../src/ui/universes';
import type { NearPort } from '../../../src/ui/world-preview';
import { worldsNear, type NearRequest } from '../../../src/ui/worlds-near';
import { commonIn, LAW_KEYS, LAWS, NONE } from '../../../src/universe/common';
import { wildOn, alienWild } from '../../../src/kinds/alien-wild/index';
import { outward, placed, systemFrame } from '../../../src/engine/body/system';
import { sceneFrame } from '../../../src/universe/scene-frames';
import { places } from '../../../src/universe/systems/orbit';
import { lifeOn } from '../../../src/universe/lives';
import { makeSystem } from '../../../src/universe/systems/make';

const settle = () => new Promise<void>(done => setImmediate(done));
function setup() {
  const r = rig(234, 506), { m, engine, session, clock } = r;
  const jobs: { request: NearRequest; port: NearPort }[] = [];
  let shown = true;
  m.attach(engine);
  m.universe = new UniversePage(m, () => ({
    onmessage: null, terminate: vi.fn(), postMessage(request) { jobs.push({ request, port: this }); },
  }));
  Object.assign(session.renderer, { sceneState: () => shown ? 'shown' : 'none' });
  Object.assign(session, { beginUniverse: vi.fn(async () => {}) });
  engine.starsNear = () => [{ seed: 271, at: [1, 0, 0], light: 1, age: 4.6, metals: 0 }];
  const preview = vi.spyOn(engine, 'preview');
  const row = (id: string) => m.rows().find(x => x.id === id)!;
  const tick = async (ms: number) => { clock.now += ms; m.tick(); await settle(); };
  m.menu!.begin();
  r.press('row-universe');
  row('universe-seed').type!('20713');
  return { ...r, jobs, preview, row, tick, show: (v: boolean) => { shown = v; } };
}

it('asks for the changed universe once after dragging and only counts worlds of the matching view', async () => {
  const { m, engine, row, draw, press, jobs, preview, tick, show } = setup();
  expect(m.rows().map(r => r.name)).toContain('Imagined life');
  expect(m.rows().map(r => r.name)).toContain('Peoples');
  await tick(1000);
  expect(preview).toHaveBeenCalledExactlyOnceWith(20713, 'spiral', NONE);
  press('row-causes');
  show(false); draw(); expect(jobs).toHaveLength(0);
  show(true); engine.pass(0); expect(jobs).toHaveLength(1);
  expect(m.universe!.worlds()).toBeNull();
  row('group-galaxies').run!();
  row('law-gas').type!('1.5');
  await tick(100);
  row('law-gas').type!('1.75');
  await tick(100);
  expect(preview).toHaveBeenCalledTimes(1);
  await tick(100); draw();
  expect(preview).toHaveBeenLastCalledWith(20713, 'spiral', { ...NONE, gas: 1.75 });
  expect(engine.common).toEqual({ ...NONE, gas: 1.75 });
  expect(jobs[0]!.port.terminate).toHaveBeenCalledTimes(1);
  expect(jobs[1]!.request.how).toEqual(engine.common);
  m.esc(); row('group-stars').run!(); row('law-planets').set!(0);
  await tick(200); draw();
  m.esc(); row('group-life').run!(); row('common-imagined').set!(.7); row('common-peoples').set!(.3);
  await tick(200); draw();
  expect(preview).toHaveBeenCalledTimes(4);
  const how = { gas: 1.75, planets: 0, imagined: .7, peoples: .3 };
  expect(preview).toHaveBeenLastCalledWith(20713, 'spiral', how);
  expect(jobs[3]!.request.how).toEqual(how);
  const answer = (i: number) => {
    const { request, port } = jobs[i]!;
    port.onmessage!(new MessageEvent('message', { data: worldsNear(request.stars, request.how) }));
  };
  answer(3);
  const latest = m.universe!.worlds();
  expect(latest).toMatchObject({ planets: 0, stars: 1 });
  answer(0); expect(m.universe!.worlds()).toBe(latest);
  m.esc(); m.esc(); row('name').type!('Test'); m.touch();
  await tick(1000);
  row('create').run!(); await settle();
  expect(preview).toHaveBeenCalledTimes(4);
  expect(commonIn(engine.shelf.list[0]!)).toEqual(how);
});

it('writes the seed and life controls in full on an upright phone', () => {
  const { dots, draw, row } = setup();
  const text = vi.spyOn(dots, 'text');
  row('universe-seed').type!('2147483647');
  draw();
  expect(text.mock.calls.map(call => call[0])).toEqual(expect.arrayContaining(['2147483647', 'Imagined life', 'Peoples', 'None']));
});

it('copies one checked code for the starting place and every cause and reads it in Seed', async () => {
  const { m, row, engine, draw, dots } = setup();
  const how = { imagined: .91, peoples: .63, wet: .45, metals: -.6, planets: 1.5, cooling: .25, gas: .75, mergers: 2, began: 4, giants: 0, multiples: 1.2 };
  const u = engine.shelf.add({ name: 'Autumn', seed: 17, start: 'cluster', ...how });
  const small = {} as CanvasImageSource;
  m.pictures = [{ ...engine.saved(), id: 6, file: new Blob(), small, universe: 17 }, { ...engine.saved(), id: 4, file: new Blob(), small: {} as CanvasImageSource, universe: 17 }];
  m.esc(); m.open('universes', {}, true); draw();
  expect(dots.insets.map(i => i.image)).toEqual([small]);
  expect(row('made-' + u.id).picture?.id).toBe(6);
  row('made-' + u.id).run!();
  expect(m.rows().map(r => r.name)).toEqual(expect.arrayContaining(['Open', 'Rename', 'Copy code', 'Delete']));
  let code = '';
  m.out.copyText = async value => { code = value; return true; };
  row('copy-code').run!(); await settle();
  expect(m.told?.text).toBe('Code copied');
  expect(code.length).toBeLessThanOrEqual(40);
  expect(readCode(code)).toEqual({ seed: 17, start: 'cluster', ...how });
  expect(universeCode(fromFile(toFile(u))!)).toBe(code);
  m.esc(); m.esc(); m.open('universe', {}, true);
  expect(row('universe-seed').type!(code.slice(0, -1))).toBe(false);
  expect(m.universe!.draft!.seed).toBe(20713);
  expect(row('universe-seed').type!(code.toLowerCase())).toBe(true);
  expect(m.universe!.draft).toMatchObject({ seed: 17, start: 'cluster', ...how });
  row('create').run!(); await settle();
  expect(engine.common).toEqual(how);
  expect(engine.shelf.list[0]).toMatchObject({ seed: 17, start: 'cluster', ...how });
});

it('keeps the whole range of each setting in a code and leaves old records alone', () => {
  for (const [start] of STARTING) for (const key of LAW_KEYS) {
    const law = LAWS[key];
    for (let i = 0; i <= Math.round((law.most - law.least) / law.step); i++) {
      const how = commonIn({ [key]: law.least + i * law.step });
      const got = readCode(universeCode({ seed: 2147483647, start, ...how }))!;
      expect(got.start).toBe(start); expect(commonIn(got)).toEqual(how);
    }
  }
  const first = { id: 1, seed: 1, start: 'spiral' as const, name: 'First' };
  expect(toFile(first)).toBe('{"almagest":"universe","version":1,"name":"First","seed":1,"start":"spiral"}');
  expect(commonIn(fromFile(toFile(first))!)).toEqual(NONE);
});

it('every preset is only the settings it names, and Like ours clears life too', () => {
  const { m, row } = setup();
  row('causes').run!();
  expect(READY.map(([name]) => name)).toEqual(['Like ours', 'Young', 'Old and red', 'Crowded', 'Empty', 'Dry', 'Full of life']);
  for (const [name, values] of [...READY.slice(1), READY[0]!]) {
    row('ready').step!(1);
    expect(row('ready').text).toBe(name);
    expect(commonIn(m.universe!.draft!)).toEqual(commonIn(values));
  }
});

it('brings the chosen life from the page to an unnamed system and its ground', async () => {
  const { m, row, session } = setup();
  row('common-imagined').set!(1); row('common-peoples').set!(1);
  row('create').run!(); await settle();
  const how = commonIn(session.obs);
  expect(how).toEqual({ imagined: 1, peoples: 1 });
  let alien = 0, peoples = 0;
  for (let seed = 1; seed <= 300 && !(alien && peoples); seed++) {
    const spec = { seed, mass: 1, age: 4.6, metals: 0 }, plain = makeSystem(spec);
    for (const b of plain.bodies.filter(b => b.make === 'sea')) {
      const life = lifeOn(plain, b, how);
      if (!life?.imagined && !life?.peoples?.includes('stations')) continue;
      session.starSystem.open({ ...spec, at: [0, 0, 0], star: true });
      const s = session.starSystem.system!, at = outward(s)(places(s, 0n).get(b.id)!);
      const scene = placed(s, systemFrame(s, sceneFrame(1), [0, 0, 0]), 0n, [at[0] + 2 * b.radius, at[1], at[2]]);
      if (life.imagined) {
        expect(alienWild.wanted!(scene)).toBeTruthy();
        expect(wildOn(scene.spheres.find(x => x.id === b.id)!.land)?.name).toBe(life.land);
        alien++;
      }
      if (life.peoples?.includes('stations')) {
        expect(scene.laid?.some(t => t.kind === 'space-station' && t.body === b.id)).toBe(true);
        peoples++;
      }
    }
  }
  expect(alien * peoples).toBeGreaterThan(0);
  expect(m.outside).toBe(false);
});
