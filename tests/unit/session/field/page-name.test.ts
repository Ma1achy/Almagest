import { describe, expect, it } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import type { BareRequest } from '../../../../src/engine/render/frame/choice';
import type { SystemStar } from '../../../../src/engine/render/level/system';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { broken, failed, succeeded } from '../../../../src/core/result';
import { nextTurn } from '../../../../src/core/workers/turn';
import { FieldQueue } from '../../../../src/session/field/queue';
import { lightFields } from '../../../../src/search/field/space/light';
import { crustFields } from '../../../../src/search/field/world/crust';
import { elementFields } from '../../../../src/search/field/world/elements';
import { chooseFields } from '../../../../src/search/field/list.dev';
import type { FieldPage } from '../../../../src/search/field/page';
import type { FieldRequest } from '../../../../src/search/field/service';
import { fieldOf, fields } from '../../../../src/search/fields';
import type { FieldDebug, FieldState } from '../../../../src/session/field/wire';
import { NONE } from '../../../../src/universe/common';
import { fieldPageName, FieldViews } from '../../../../src/session/field/view';
import { keyOf, openCatalogue } from '../../../../src/universe/catalogue/index';
import { HOME } from '../../../../src/universe/address/home';
import { placeKey } from '../../../../src/universe/address/place-key';
import type { StarPlace } from '../../../../src/universe/address';
import { galaxyIn } from '../../../../src/session/galaxy/frame';
import { valueOf } from '../../names/value';

describe('all orphaned fields are registered', () => {
  it('registers light, crust and element fields in the field register', () => {
    const ids = new Set(fields.map(f => f.id));
    for (const group of [lightFields, crustFields, elementFields]) {
      for (const field of group) {
        expect(ids.has(field.id), field.id).toBe(true);
        expect(fieldOf(field.id).id).toBe(field.id);
      }
    }
  });
});

describe('standing field pages follow their requests', () => {
  it('distinguishes the field, node and part of a standing page', () => {
    const a = fieldPageName('galaxy.density', 'g0', '');
    const b = fieldPageName('galaxy.density', 'g1', '');
    const c = fieldPageName('galaxy.density', 'g1', 'across');
    expect(a).not.toBe(b);
    expect(b).not.toBe(c);
    expect(c).not.toBe(fieldPageName('galaxy.dust', 'g1', 'across'));
  });

  it.each(['universe.growth', 'galaxy.density height'])('requests a fresh %s field page when the date or an edit revision changes', async field => {
    const asked: FieldRequest[] = [];
    const jobs: Pick<Jobs, 'request'> = {
      request: <T>(plan: { run?: (job: string, data: unknown) => Promise<unknown> }, job: string, data: unknown) => plan.run!(job, data) as Promise<T>,
    };
    const blankPage = (request: FieldRequest): FieldPage => ({
      field: request.field, shape: 'epoch', unit: 'ratio', state: 'used', geometry: 'points', positionUnit: '',
      log: false, positions: new Float64Array([0, 0, 0]), ids: [], side: 0, values: Float64Array.from([1]),
      rgba: new Uint8Array([255, 255, 255, 255]), key: [{ value: 1, rgba: [255, 255, 255, 255] }], labels: [], mixed: false,
    });
    const views = new FieldViews(() => jobs, async request => {
      asked.push(request);
      return succeeded(blankPage(request));
    }, () => {});

    const sky = openCatalogue({ seed: 1 }), homeAddress = keyOf(HOME);
    const { frame: scene } = valueOf(galaxyIn(sky, universeFrame(), HOME));
    const choice = valueOf(chooseFields(field));
    const run = async (time: bigint, fieldState?: FieldState, seed?: number) => {
      const debug: FieldDebug = { ...DEBUG, fields: choice, fieldState };
      const request: BareRequest = {
        address: homeAddress, time, camera: defaultCamera(640, 480),
        frames: { scene, known: [scene] }, viewChanged: true, seed,
        debug,
      };
      views.begin(request);
      const level = {
        here: () => [{ address: homeAddress, galaxy: { frame: scene } }],
        size: () => ({ distanceM: 1, radiusM: 1, errorM: 0 }),
        children: () => [],
        flat: () => {},
      };
      const hung = views.hang({ roots: ['galaxies'], levels: { galaxies: level } });
      hung.levels.galaxies!.here({ address: 'root' }, {
        ...request, at: { frame: scene, cell: [0, 0, 0], offset: [0, 0, 0] }, sceneOffset: [0, 0, 0], focalPx: 500,
      });
      expect(hung.levels.galaxies!.size).toBe(level.size);
      expect(hung.levels.galaxies!.children).toBe(level.children);
      expect(hung.levels.galaxies!.flat).toBe(level.flat);
      const result = views.ask(new FlatScene());
      await new Promise(done => setTimeout(done, 0));
      return result;
    };

    const missing = await run(0n);
    expect(asked).toHaveLength(0);
    expect([...missing!.notes.values()]).toEqual(['No universe seed for this field']);

    await run(0n, undefined, 7);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.address).toMatchObject({ seed: 7, ticks: '0', changes: 0 });

    if (field === 'universe.growth') await run(0n, undefined, 7);
    expect(asked).toHaveLength(1);

    await run(1000n, undefined, 7);
    expect(asked).toHaveLength(2);
    expect(asked[1]!.address).toMatchObject({ ticks: '1000', changes: 0 });
    expect(asked.map(r => r.view.side)).toEqual(field === 'universe.growth' ? [2, 2] : [5, 17]);

    const edit = (value: string, revision: number): FieldState => ({ revision, how: NONE, edits: {
      changes: [{ address: { galaxy: HOME }, op: 'set', field: 'name', value, since: '1000', order: 1 }],
      tiles: [],
    } });
    await run(1000n, edit('First', 1), 7);
    expect(asked).toHaveLength(3);
    expect(asked[2]!.address).toMatchObject({ ticks: '1000', changes: 1 });
    await run(1000n, edit('Second', 2), 7);
    expect(asked).toHaveLength(4);
    expect(asked[3]!.edits?.changes[0]?.value).toBe('Second');
  });
});

it('keeps the standing slice until the page for its new reach or centre is ready', async () => {
  const jobs = new Jobs({ size: 1, run: () => broken('Fields run on their own worker'), stop() {} });
  const asked: FieldRequest[] = [];
  const queue = new FieldQueue(() => jobs, async request => {
    asked.push(request);
    const page: FieldPage = {
      field: request.field, shape: 'space', unit: 'm', state: 'used', geometry: 'page', positionUnit: 'm',
      log: false, positions: Float64Array.of(request.view.halfM!, ...request.view.centre!.systemM!), ids: [],
      side: request.view.side, values: Float64Array.of(1), rgba: Uint8Array.of(255, 255, 255, 255),
      key: [], labels: [], mixed: false,
    };
    return succeeded(page);
  }, () => {});
  const slice = (halfM: number, x: number) => {
    const view = { side: 17, halfM, centre: { systemM: [x, 0, 0] satisfies [number, number, number] } };
    const request = { field: 'system.distance', address: { seed: 1, ticks: '0' }, view };
    queue.want([{ slot: 'slice', side: view.side, errorPx: 8, request }]);
  };
  try {
    slice(1000, 20);
    await nextTurn();
    const first = queue.page('slice')?.page;
    expect(first?.positions[0]).toBe(1000);
    slice(2000, 20);
    expect(queue.page('slice')?.page).toBe(first);
    await nextTurn();
    expect(queue.page('slice')?.page.positions[0]).toBe(2000);
    slice(2000, 40);
    await nextTurn();
    expect(queue.page('slice')?.page.positions[1]).toBe(40);
    expect(asked).toHaveLength(3);
  } finally {
    queue.want([]);
    jobs.stop();
  }
});

it('opens the system field once at each visible system, using each place rather than the camera address', async () => {
  const asked: FieldRequest[] = [];
  const jobs: Pick<Jobs, 'request'> = {
    request: <T>(plan: { run?: (job: string, data: unknown) => Promise<unknown> }, job: string, data: unknown) => plan.run!(job, data) as Promise<T>,
  };
  const views = new FieldViews(() => jobs, async request => {
    asked.push(request);
    return failed({ kind: 'worker', message: 'This test inspects the requests' });
  }, () => {});
  const galaxy = keyOf(HOME), sky = openCatalogue({ seed: 1 });
  const { frame: scene } = valueOf(galaxyIn(sky, universeFrame(), HOME));
  const frames = { scene, known: [scene] }, camera = defaultCamera(640, 480);
  views.begin({ camera, frames, address: galaxy, time: 0n, seed: 1, viewChanged: true,
    debug: { ...DEBUG, fields: valueOf(chooseFields('system.age')) } });
  const world = views.hang({
    roots: ['systems'], levels: { systems: {
      here(parent) {
        const system = parent as SystemStar, made = system.materialize();
        return ['A', 'B'].map(id => ({ address: system.address + '/' + id, system: made!.scene.frame,
          place: { galaxy, star: made!.scene.of, body: id }, sphere: { id, radiusM: 1 } }));
      },
      size: () => ({ distanceM: 1, radiusM: 1, errorM: 0 }),
      children: () => [],
      flat: () => {},
    } },
  });
  for (const index of [1, 2]) {
    const star: StarPlace = [1, 2, 3, 4, index];
    const frame = { ...scene, id: placeKey({ galaxy, star }) };
    const parent = { address: frame.id, materialize: () => ({
      scene: { frame, time: 0n, of: star, spheres: [], detailed: 0 }, frames,
    }) } satisfies SystemStar;
    world.levels.systems!.here(parent, { focalPx: 500 } as never);
  }
  views.ask(new FlatScene());
  expect(asked.map(request => request.address.star)).toEqual([[1, 2, 3, 4, 1], [1, 2, 3, 4, 2]]);
});
