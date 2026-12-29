import { describe, expect, it } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import type { BareRequest, ChangeMark } from '../../../../src/engine/render/frame/choice';
import type { Jobs } from '../../../../src/engine/run/jobs/queue';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../src/core/result';
import { lightFields } from '../../../../src/search/field/space/light';
import { crustFields } from '../../../../src/search/field/world/crust';
import { elementFields } from '../../../../src/search/field/world/elements';
import { chooseFields } from '../../../../src/search/field/list.dev';
import type { FieldPage } from '../../../../src/search/field/page';
import type { FieldRequest } from '../../../../src/search/field/service';
import { fieldOf, fields } from '../../../../src/search/fields';
import { fieldPageName, FieldViews } from '../../../../src/session/field/view';
import { keyOf, openCatalogue } from '../../../../src/universe/catalogue/index';
import { HOME } from '../../../../src/universe/address/home';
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

  it('requests a fresh field page when the date or the count of changes moves', async () => {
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
    const run = async (time: bigint, changeMarks?: readonly ChangeMark[]) => {
      const request: BareRequest = {
        address: homeAddress, time, camera: defaultCamera(640, 480),
        frames: { scene, known: [scene] }, viewChanged: true, seed: 1,
        debug: { ...DEBUG, fields: choice },
        ...(changeMarks !== undefined && { changeMarks }),
      };
      views.begin(request, null);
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

    await run(0n, []);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.address).toMatchObject({ ticks: '0', changes: 0 });

    await run(0n);
    expect(asked).toHaveLength(1);

    await run(1000n);
    expect(asked).toHaveLength(2);
    expect(asked[1]!.address).toMatchObject({ ticks: '1000', changes: 0 });

    await run(1000n, [{ frame: homeAddress, position: [0, 0, 0], scope: 'galaxy' }]);
    expect(asked).toHaveLength(3);
    expect(asked[2]!.address).toMatchObject({ ticks: '1000', changes: 1 });
  });
});
