import { townSurvey } from '../../../../../src/makers/built/settlements/town/survey';
import type { WorldCivilisation } from '../../../../../src/makers/built/settlements/world';
import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { buildRegionGrid, finishSurvey, gridCellOf } from '../../../../../src/makers/built/settlements/siting/terrain';
import { surveyQuay } from '../../../../../src/makers/built/settlements/town/quay';
import buildings from '../../../../../src/makers/built/towns/buildings/plug';
import type { FaceName, Take } from '../../../../../src/universe/address/faces';
import { NONE } from '../../../../../src/universe/common';
import { YEAR_STEPS } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';
import { plainGround } from '../settlements/settlement-ground';

const grid = buildRegionGrid({ ...plainGround(), elevationM: x => -x, waterDepthM: x => Math.max(0, x) },
  7, { size: 32, halfExtentM: 160 });
const site = { centre: [-5, 5] as const, cellIndex: gridCellOf(grid, -5, 5), rank: 2 };
const survey = valueOf(finishSurvey(surveyQuay(grid, site, ['boat'], ([x]) => succeeded({
  sea: x > 0, depthM: Math.max(0, x), suitable: x > 0, highWaterM: 1.4, tidalRangeM: 2.8, bedHeightM: -x,
}))))!;
const address = '10/273/448/247/0>8/12/3/0/17>AC2>thing region/2/settlement/7/work/';
const quay = { ...survey, id: address + 'quay-1', builtYear: 60 };
const well = { kind: 'well-house', at: site.centre, wellDepthM: 7, id: address + 'well-0', builtYear: 0 };
const town = { works: [quay, well], foundedYear: 20 };
const formerSite = { address: address.split('/work/')[0] };
const surveyed = (moment: bigint) => ({
  record: { originMoment: 0n, fall: { years: 85 } }, snapshot: { moment },
  regions: [{ centreDir: [1, 0, 0], town: () => town, settlements: moment < 85n * YEAR_STEPS
    ? { sites: [formerSite] }
    : { beforeAbandonment: {}, sites: [], ruins: [{ ...formerSite, abandonedYear: 85, formerSite }] } }],
});
const universe = { seed: 101, how: { ...NONE, peoples: 1 } };
const missing = failed({ kind: 'part-not-in-yet', what: 'a sea reading' } as const);
const take = (async (face: FaceName) => face === 'town-works'
  ? succeeded(await buildings.gives['town-works'].open(take, universe)) : succeeded({
  of: async ({ moment }: { moment: bigint }) => {
    const level = Number(moment / YEAR_STEPS) - 81;
    const readers = {
      peoples: { town: async (address: string) => townSurvey(surveyed(moment) as unknown as WorldCivilisation, address),
        people: { fall: { years: 85 }, originMoment: 0n, baseRecord: { body: { stepRiseM: 0.17 } },
        causes: { gravityMs2: 9.81, radiusM: 6371000 } } },
      climate: { at: () => succeeded({ windEastMS: 2, windNorthMS: 1, windSpeedMS: Math.sqrt(5) }) },
      waters: { at: () => level === 3 ? missing : succeeded({ depthM: 4 + level, surfaceLevelM: level, bedHeightM: -4,
        surfacePresent: true, liquid: 'water', column: { densityKgM3: 1025 }, iceCoverShare: level === 2 ? 1 : 0 }) },
      ground: { at: () => succeeded({ reliefM: 29, figureRiseM: 0 }) },
    };
    return succeeded(readers[face as keyof typeof readers]);
  },
})) as Take;
const read = async (year: number, id = quay.id) =>
  (await buildings.gives['town-works'].open(take, universe)).of({ address: id, moment: BigInt(year) * YEAR_STEPS });
const spot = { direction: [1, 0, 0] as [number, number, number], cellM: 0.12 };

it('locates occupied berths in the surveyed frame and lifts only the boats with the water', async () => {
  expect(survey.breakwater).toHaveLength(11);
  expect(await read(79)).toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
  const low = valueOf(await read(81)), high = valueOf(await read(82));
  expect(low.placement).toEqual(high.placement);
  expect(low.berths).toHaveLength(3);
  for (const [i, answer] of low.berths.entries()) {
    const a = valueOf(answer), b = valueOf(high.berths[i]!);
    expect(b.atM[2] - a.atM[2]).toBeCloseTo(1);
    expect(b.clearanceM - a.clearanceM).toBeCloseTo(1);
    expect(a.draughtM).toBeGreaterThan(0);
    expect(a.atM[1]).toBeLessThan(0);
  }
  const laid = valueOf(low.at(spot));
  const raised = valueOf(high.at(spot));
  const below = (scene: typeof laid) => {
    const points = [];
    for (const { p, corners } of scene.meshes) {
      for (let i = 0; i < corners; i++) {
        const z = p[3 * i + 2]!;
        if (p[3 * i]! > 42 && p[3 * i + 1]! < -8 && z < 0) points.push(z);
      }
    }
    return points;
  };
  const foot = below(laid);
  expect(foot.length).toBeGreaterThan(0);
  expect(below(raised)).toEqual(foot);
  expect(Array.from(laid.copies).some(copy => copy.m[11] === valueOf(low.berths[0]!).atM[2])).toBe(true);
  for (const mesh of laid.meshes) expect(Array.from(mesh.p).every(Number.isFinite)).toBe(true);
});

it('keeps the quay when ice refuses a hull, passes on absent readings and remembers abandoned works', async () => {
  const blocked = valueOf(await read(83));
  expect(blocked.berths[0]).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(valueOf(blocked.at(spot)).meshes.length).toBeGreaterThan(0);
  expect(await read(84)).toEqual(missing);
  expect(await read(85)).toMatchObject({ ok: true, value: { occupied: false, berths: [] } });
});

it('returns the well mesh through the building command at the measured elevation', async () => {
  const verb = buildings.verbs.find(card => card.name === 'building')!;
  const reply = await verb.answer({ ...universe, address, moment: 81n * YEAR_STEPS, args: [well.id], flags: { cell: '0.1' }, take });
  expect(reply).toMatchObject({ ok: true, value: { placement: { originM: [-5, 5, 29] }, triangles: expect.any(Number) } });
  expect(valueOf(valueOf(await read(81, well.id)).at(spot)).meshes.length).toBeGreaterThan(0);
});
