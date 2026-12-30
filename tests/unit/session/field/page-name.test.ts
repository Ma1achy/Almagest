import { describe, expect, it } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import type { BareRequest } from '../../../../src/engine/render/frame/choice';
import type { SystemStar } from '../../../../src/engine/render/level/system';
import type { Jobs } from '../../../../src/engine/run/jobs/queue';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../src/core/result';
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

describe('field page name holds date and change count', () => {
  it('distinguishes pages by ticks and change count', () => {
    const a = fieldPageName('galaxy.density', 'g0', '', undefined, '0', 0);
    const b = fieldPageName('galaxy.density', 'g0', '', undefined, '100', 0);
    const c = fieldPageName('galaxy.density', 'g0', '', undefined, '100', 1);
    expect(a).not.toBe(b);
    expect(b).not.toBe(c);
    expect(c).toContain('|100|1');
  });

  it('requests a fresh field page when the date or an edit revision changes', async () => {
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
    const choice = valueOf(chooseFields('universe.growth'));
    const run = async (time: bigint, fieldState?: FieldState) => {
      const debug: FieldDebug = { ...DEBUG, fields: choice, fieldState };
      const request: BareRequest = {
        address: homeAddress, time, camera: defaultCamera(640, 480),
        frames: { scene, known: [scene] }, viewChanged: true, seed: 1,
        debug,
      };
      views.begin(request);
      const hung = views.hang({
        roots: ['galaxies'],
        levels: {
          galaxies: {
            here: () => [{ address: homeAddress, galaxy: { frame: scene } }],
            size: () => ({ distanceM: 1, radiusM: 1, errorM: 0 }),
            children: () => [],
            flat: () => {},
          },
        },
      });
      hung.levels.galaxies!.here({ address: 'root' }, { focalPx: 500 } as never);
      views.ask(new FlatScene());
      await new Promise(done => setTimeout(done, 0));
    };

    await run(0n);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.address).toMatchObject({ ticks: '0', changes: 0 });

    await run(0n);
    expect(asked).toHaveLength(1);

    await run(1000n);
    expect(asked).toHaveLength(2);
    expect(asked[1]!.address).toMatchObject({ ticks: '1000', changes: 0 });

    const edit = (value: string, revision: number): FieldState => ({ revision, how: NONE, edits: {
      changes: [{ address: { galaxy: HOME }, op: 'set', field: 'name', value, since: '1000', order: 1 }],
      tiles: [],
    } });
    await run(1000n, edit('First', 1));
    expect(asked).toHaveLength(3);
    expect(asked[2]!.address).toMatchObject({ ticks: '1000', changes: 1 });
    await run(1000n, edit('Second', 2));
    expect(asked).toHaveLength(4);
    expect(asked[3]!.edits?.changes[0]?.value).toBe('Second');
  });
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
