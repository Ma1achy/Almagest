import { expect, it } from 'vitest';
import { buildWorldClimate, gridOf, skyOf } from '../../../../../src/makers/land/climate';
import { evaluateSystemSpaceWorks, momentAfterYears } from '../../../../../src/makers/built/space-works';
import { worksLight } from '../../../../../src/makers/built/space-works/light';
import { peopleOf, sunlikeSystem } from '../../../makers/built/space-works/home';
import { CLIMATES } from '../../../makers/land/climate/worlds';
import { climateUnderWorks } from '../../../../../src/session/world-fields/climate/shade';
import { plugFaults } from '../../../../../src/session/plug/register';
import { plugs } from '../../../../../src/session/plug/cards';

it('re-solves the existing climate under a century of shade with the same greenhouse', () => {
  const address = '10/273/448/247/0>8/12/3/0/17';
  const { system, home } = sunlikeSystem(309);
  const hotHome = { ...home, warmth: 330 };
  const record = peopleOf(system, home);
  const made = (at: bigint) => evaluateSystemSpaceWorks(system, address, at, [{ body: hotHome, record }], false);
  const mature = momentAfterYears(record.originMoment, record.plan.steps.stars.firstReachedYears! + 300);
  const shade = made(mature).greatWorks.find(({ record }) => record.kind === 'sun-shade')!.record;
  const before = shade.foundedMoment - 1n;
  const after = momentAfterYears(shade.foundedMoment, 100);
  const sky = skyOf(system, home)!;
  const groundM = () => 800;
  const natural = buildWorldClimate({ ...CLIMATES.terra, sky, warmth: { greenhouse: 1 } }, groundM, { n: 8 });
  const read = (at: bigint) => climateUnderWorks(natural, groundM, system, home.id, worksLight(system, made(at)));
  const { cellsAFace } = natural.solution;
  const meanK = (climate: typeof natural) => gridOf(cellsAFace).mean(climate.solution.meanTempK);
  const early = read(before), late = read(after), again = read(before);
  if (!early.ok || !late.ok || !again.ok) throw new Error('Expected dated seasonal climates');
  const atEnd = made(after);
  const withoutShade = { ...atEnd, greatWorks: atEnd.greatWorks.filter(({ record }) => record.address !== shade.address) };
  const bareAtEnd = climateUnderWorks(natural, groundM, system, home.id, worksLight(system, withoutShade));
  if (!bareAtEnd.ok) throw new Error(bareAtEnd.error.kind);
  expect(late.value.record.sky.suns[0]!.fluxWm2).toBeLessThan(early.value.record.sky.suns[0]!.fluxWm2);
  expect(late.value.solution.greenhouse).toBe(natural.solution.greenhouse);
  expect(meanK(late.value)).toBeLessThan(meanK(early.value));
  expect(meanK(late.value)).toBeLessThan(meanK(bareAtEnd.value));
  expect(again.value.solution.meanTempK).toEqual(early.value.solution.meanTempK);
});

it('keeps the worked climates and town inputs downstream of baseline settlement planning', () => {
  expect(plugFaults(plugs)).toEqual([]);
});
