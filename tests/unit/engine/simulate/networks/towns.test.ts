import { it, expect, describe } from 'vitest';
import {
  buildRegionGrid,
  type PeopleBaseRecord,
  type WorldCauses,
  type WorldPeopleRecord,
  deriveWorldPeople,
  ALL_PEOPLE_BASES,
  evaluateCivilisationAt,
  momentAtElapsedYears,
  planRegionSettlements,
  buildTownAt,
  buildWorldCivilisation,
} from '../../../../../src/makers/built/settlements';
import { ground, sampleCauses, peopleOf, yearOf, townOf, LAND, spaceFor } from './town';
import { buildTownInfrastructure, choosePeopleNetSuite, buildWorldInfrastructure } from '../../../../../src/makers/built/networks';

describe('civilisation infrastructure', () => {

  it('makes two towns of one people alike in kind and towns of unlike peoples unlike', () => {
    const origin = 0n;
    const grid = buildRegionGrid(ground, 3030, { size: 64, halfExtentM: 9600 });

    const makeRecordWithBase = (base: PeopleBaseRecord, causes: WorldCauses): WorldPeopleRecord => {
      const template = deriveWorldPeople(causes, { peoplesRarity: 1, includeOtherSocieties: true }, { forcePresent: true, originMoment: origin })!;
      return { ...template, baseRecord: base, parentBases: [base.id, base.id], blendWeight: 0 };
    };

    const humanBase = ALL_PEOPLE_BASES.find(b => b.id === 'harbour-city-now')!;
    const seaBase = ALL_PEOPLE_BASES.find(b => b.id === 'weft')!;
    const darkSoundBase = ALL_PEOPLE_BASES.find(b => b.id === 'toll')!;
    const daylightBase = ALL_PEOPLE_BASES.find(b => b.id === 'umbrel')!;

    const humanCauses = sampleCauses(3030);
    const humanRecord = makeRecordWithBase(humanBase, humanCauses);
    const humanSnap = evaluateCivilisationAt(humanRecord, momentAtElapsedYears(origin, 2350));
    const humanReg = planRegionSettlements(grid, humanRecord, humanSnap, 'r-human', 3030, { maxSites: 6 });

    const humanTownA = buildTownInfrastructure(
      buildTownAt(humanReg.sites[0]!, grid, humanRecord, humanSnap),
      humanReg.sites[0]!,
      grid,
      humanCauses,
      humanRecord,
      humanSnap,
      [1, 0, 0],
    );
    const humanTownB = buildTownInfrastructure(
      buildTownAt(humanReg.sites[1]!, grid, humanRecord, humanSnap),
      humanReg.sites[1]!,
      grid,
      humanCauses,
      humanRecord,
      humanSnap,
      [1, 0, 0],
    );

    expect(humanTownA.choice.activeKinds).toEqual(humanTownB.choice.activeKinds);
    expect(humanTownA.choice.usesLamps).toBe(true);
    expect(humanTownB.choice.usesLamps).toBe(true);
    expect(humanTownA.nightLightPowerW).toBeGreaterThan(0);

    const seaCauses = sampleCauses(3031, { waterShare: 0.92 });
    const seaRecord = makeRecordWithBase(seaBase, seaCauses);
    const seaSnap = evaluateCivilisationAt(seaRecord, momentAtElapsedYears(origin, 1400));
    const seaTown = buildTownInfrastructure(
      buildTownAt(humanReg.sites[0]!, grid, seaRecord, seaSnap),
      humanReg.sites[0]!,
      grid,
      seaCauses,
      seaRecord,
      seaSnap,
      [1, 0, 0],
    );
    expect(seaTown.choice.pipesAir).toBe(true);
    expect(seaTown.choice.activeKinds).toContain('air');
    expect(seaTown.choice.canBurnFuel).toBe(false);
    expect(seaTown.smokeFluxKgS).toBe(0);
    expect(seaTown.choice.activeKinds).not.toEqual(humanTownA.choice.activeKinds);

    const darkCauses = sampleCauses(3032, { temperatureK: 460 });
    const darkRecord = makeRecordWithBase(darkBaseOrThrow(darkSoundBase), darkCauses);
    const darkSnap = evaluateCivilisationAt(darkRecord, momentAtElapsedYears(origin, 1600));
    const darkTown = buildTownInfrastructure(
      buildTownAt(humanReg.sites[0]!, grid, darkRecord, darkSnap),
      humanReg.sites[0]!,
      grid,
      darkCauses,
      darkRecord,
      darkSnap,
      [1, 0, 0],
    );
    expect(darkTown.choice.usesLamps).toBe(false);
    expect(darkTown.nightLightPowerW).toBe(0);
    expect(darkTown.choice.pipesSound).toBe(true);
    expect(darkTown.choice.activeKinds).toContain('sound');
    expect(darkTown.choice.activeKinds).not.toEqual(seaTown.choice.activeKinds);

    const sunCauses = sampleCauses(3033, { temperatureK: 282 });
    const sunRecord = makeRecordWithBase(daylightBase, sunCauses);
    const sunSnap = evaluateCivilisationAt(sunRecord, momentAtElapsedYears(origin, 1400));
    const sunChoice = choosePeopleNetSuite(sunRecord, sunCauses, sunSnap);
    expect(sunChoice.pipesDaylight).toBe(true);
    expect(sunChoice.activeKinds).toContain('light');
  });

  it('grows the same net from farming through steam as one story and leaves ruins and dead turning relays', () => {
    const causes = sampleCauses(5150);
    const origin = 0n;
    const whole = peopleOf(causes);
    const fallen = yearOf(whole, 'orbit') + 500;
    const record: WorldPeopleRecord = { ...whole, fall: { years: fallen, cause: 'test' } };
    const grid = buildRegionGrid(ground, 5150, { size: 64, halfExtentM: 9600 });

    const farming = record.plan.steps.farming.firstReachedYears;
    expect(farming).not.toBeNull();
    expect(townOf(record, 0, grid).town.camp).toBeDefined();
    const t0 = townOf(record, Math.ceil(farming!), grid);
    expect(t0.town.camp).toBeUndefined();
    const t100 = townOf(record, record.plan.citiesYears! + 100, grid);
    const t1000 = townOf(record, yearOf(record, 'steam') + 100, grid);

    const w0 = t0.nets.find(n => n.kind === 'water')!;
    const w100 = t100.nets.find(n => n.kind === 'water')!;
    const w1000 = t1000.nets.find(n => n.kind === 'water')!;

    for (const foundingNode of w0.nodes.filter(n => n.role === 'source')) {
      const in100 = w100.nodes.find(n => n.id === foundingNode.id)!;
      const in1000 = w1000.nodes.find(n => n.id === foundingNode.id)!;
      expect(in100.at).toEqual(foundingNode.at);
      expect(in1000.at).toEqual(foundingNode.at);
      expect(in1000.builtYear).toBe(0);
    }

    const ditchId = `${t0.townAddress}/net/water/link/ditch-0`;
    expect(w0.links.some(l => l.id === ditchId)).toBe(true);
    expect(w100.links.some(l => l.id === ditchId)).toBe(true);
    expect(w1000.links.some(l => l.id === ditchId)).toBe(true);

    const aqueductId = `${t0.townAddress}/net/water/link/aqueduct`;
    expect(w0.links.some(l => l.id === aqueductId)).toBe(false);
    expect(w100.links.some(l => l.id === aqueductId)).toBe(true);
    expect(w1000.links.some(l => l.id === aqueductId)).toBe(true);

    const towerId = `${t0.townAddress}/net/water/store/water-tower`;
    expect(w100.nodes.some(n => n.id === towerId)).toBe(false);
    expect(w1000.nodes.some(n => n.id === towerId)).toBe(true);
    expect(w1000.links.some(l => l.subkind === 'ring-main' && l.redundantCorridor)).toBe(true);

    const ruinMoment = momentAtElapsedYears(origin, fallen + 1400);
    const ruinWorldCiv = buildWorldCivilisation(
      causes,
      { peoplesRarity: 1, referenceOriginMoment: origin },
      ruinMoment,
      { forcePresent: true, originMoment: origin },
      { ...LAND, regionCount: 2, gridSize: 48 },
    )!;
    const ruinWorldAdjusted = {
      ...ruinWorldCiv,
      record,
      snapshot: evaluateCivilisationAt(record, ruinMoment),
    };
    const ruinInfra = buildWorldInfrastructure(ruinWorldAdjusted, 1, { space: spaceFor(record, ruinMoment) });
    expect(ruinInfra.ok).toBe(true);
    if (ruinInfra.ok) {
      expect(ruinInfra.value.system.deadRelaysStillTurning).toBeGreaterThan(0);
      const sysMsg = ruinInfra.value.system.nets.find(n => n.kind === 'messages')!;
      const deadRelays = sysMsg.nodes.filter(n => n.subkind === 'relay' && n.state === 'ruined' && n.stillTurning);
      expect(deadRelays.length).toBeGreaterThan(0);

      const siteForRuinTown = planRegionSettlements(
        grid,
        record,
        evaluateCivilisationAt(record, momentAtElapsedYears(origin, fallen - 100)),
        `${causes.bodyAddress}/region/0`,
        5150,
      ).sites[0]!;
      const collapsedSnap = evaluateCivilisationAt(record, ruinMoment);
      const collapsedTown = buildTownAt(siteForRuinTown, grid, record, collapsedSnap);
      const collapsedTownInfra = buildTownInfrastructure(
        collapsedTown,
        siteForRuinTown,
        grid,
        causes,
        record,
        collapsedSnap,
        [1, 0, 0],
      );
      const dryAqueduct = collapsedTownInfra.nets
        .find(n => n.kind === 'water')!
        .links.find(l => l.subkind === 'aqueduct')!;
      expect(dryAqueduct.state).toBe('ruined');
      expect(collapsedTownInfra.solvedByKind.water!.linkFlows[dryAqueduct.id]!.flowIn).toBe(0);
    }
  });
});


function darkBaseOrThrow(base: PeopleBaseRecord | undefined): PeopleBaseRecord {
  if (!base) throw new Error('expected toll people base');
  return base;
}
