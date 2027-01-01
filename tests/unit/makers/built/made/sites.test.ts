import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import machines from '../../../../../src/makers/built/made/plug';
import type { MachineFittings, MachineJob, MachinePlacement } from '../../../../../src/makers/built/made/gives';
import type { PlaceAsked, Take } from '../../../../../src/universe/address/faces';
import { inWordsOf, standIns } from '../../../names/stand-in';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { YEAR_STEPS } from '../../../../../src/universe/time/clock';

const frame = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const, body: 'AC2' };
const world = placeKey({ ...frame, star: [...frame.star] });
const mill = placeKey({ ...frame, star: [...frame.star], thing: 'region/1/settlement/2/work/mill-1' });
const shop = placeKey({ ...frame, star: [...frame.star], thing: 'region/1/settlement/2/bldg/p0-2' });
const at = YEAR_STEPS * 100n;
const asked = { address: world, moment: at + YEAR_STEPS * 40n };

const takeWith = (machineFitting?: MachineFittings['machineFitting'], fall?: bigint): Take => {
  const infra = inWordsOf({
    networks: (date: PlaceAsked) => ({
      infrastructure: () => fall !== undefined && date.moment >= fall ? succeeded({
        worldCiv: { regions: [{ settlements: { beforeAbandonment: { moment: fall - 1n } } }] }, regions: [],
      }) : succeeded({ worldCiv: { regions: [] }, regions: [{
        centreDir: [0, 0, 1], grid: { stepM: 30 },
        towns: [{ site: { foundedMoment: at }, town: {
          works: [{ id: mill, kind: 'water-mill', at: [0, 0], builtYear: 40, why: 'At the descending part of the stream.' }],
          plots: [{ id: 'p0-2', building: { id: shop }, use: 'work-smith', centre: [30, 0], builtYear: 20, why: 'Work on the plot.' }],
        }, slots: [{ at: [0, 0], workKind: 'water-mill', netKind: 'power', powerW: 1400 }], houses: [{ plotId: 'p0-2', powerW: 75 }] }],
      }] }),
    }),
  });
  const base = standIns({
    ground: { radiusM: 6_371_000, at: () => succeeded({ reliefM: 27, figureRiseM: 0, flowM3S: 2.2 }) },
    networks: infra.networks,
  }, face => ({ kind: 'not-in-yet', face, asker: 'test' }));
  return machineFitting
    ? (async name => name === 'networks' ? succeeded({ of: async (date: PlaceAsked) => succeeded({ machineFitting, ...infra.networks(date) }) }) : base(name)) as Take
    : base;
};

it('gives dated machine sites only where the real plan holds a mill or workshop', async () => {
  const face = await machines.gives['machine-sites'].open(takeWith());
  const later = await face.of(asked), earlier = await face.of({ ...asked, moment: asked.moment - 1n });
  if (!later.ok || !earlier.ok) throw new Error('The machine sites did not open');
  const address = mill + '/machine';
  expect(later.value.locate?.(address)).toMatchObject({ ok: true, value: {
    address, parent: mill, heightM: 27, networkW: 1400, flowM3S: 2.2, built: asked.moment,
  } });
  expect(earlier.value.locate?.(address)).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  expect(later.value.one(address)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  const direction = { direction: [0, 0, 1] as [number, number, number], cellM: 1 };
  expect(later.value.nearby?.(direction, 20, 10)).toMatchObject({ ok: true, value: [{ parent: mill }] });
  expect(later.value.nearby?.(direction, 40, 10)).toMatchObject({ ok: true, value: [{ parent: mill }, { parent: shop }] });
});

it('keeps the mount of an abandoned mill without quoting its former network power', async () => {
  const fall = asked.moment + 1n;
  const face = await machines.gives['machine-sites'].open(takeWith(undefined, fall));
  const ruined = await face.of({ ...asked, moment: fall });
  if (!ruined.ok) throw new Error(ruined.error.kind);
  expect(ruined.value.locate?.(mill + '/machine')).toMatchObject({ ok: true, value: {
    parent: mill, built: asked.moment, networkW: undefined,
  } });
});

it('hands a dated fitting through the site face with its actual support and power brief', async () => {
  const placement: MachinePlacement = {
    centreDir: [0, 0, 1], radiusM: 6_371_000, spanM: 2,
    frame: { originM: [0, 0, 27], along: [1, 0] },
  };
  const job: MachineJob = {
    need: 'mine', design: 'five-foot-drill', built: asked.moment, craftLevel: 2,
    gravityMS2: 8, densityKgM3: 1.1, flowMS: 0, state: 'new', condition: 1,
    hand: { arms: 5, digits: 3, breadthM: 0.33, gripM: 0.12, heightM: 1.7, forceN: 300, massKg: 90, reachM: 1 },
    materials: { iron: 'iron', polished: 'iron', basalt: 'basalt', rubber: 'grey rubber', copper: 'copper', flint: 'flint' },
    inputW: 75, usefulW: 60,
  };
  const face = await machines.gives['machine-sites'].open(takeWith(site => site.parent === shop
    ? succeeded({ job, placement })
    : failed({ kind: 'part-not-in-yet', what: 'waterwheel fittings' })));
  const earlier = await face.of({ ...asked, moment: asked.moment - 1n }), later = await face.of(asked);
  if (!earlier.ok || !later.ok) throw new Error('The machine sites did not open');
  const address = shop + '/machine';
  expect(later.value.one(address)).toEqual(succeeded({ address, job, placement }));
  expect(earlier.value.one(address)).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
});
