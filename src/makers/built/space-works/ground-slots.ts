import { workAddress } from './address';
import { succeeded, type Result } from '../../../core/result';
import { byName, draw } from '../../../core/random/chain';
import type { Moment } from '../../../universe/time/clock';
import type { Body, StarSystem, Vector3 } from '../../../universe/systems/record';
import type { GreatWorkRecord } from './great';
import type { SpaceWorkRecord } from './design/parts';
import type { WorldPeopleRecord } from '../settlements/people';
import { availableMaterialsFor } from './design/materials';
import { unavailableWorkMaterial, type SpaceWorkFault } from './faults';
import { makersAt } from './design/people-face';
import {
  FULL_TURN_RAD,
  clampRange,
  elapsedYearsBetweenMoments,
  momentAfterYears,
  type Kilograms,
  type Metres,
  type Watts,
} from './units';

export type GroundSlotKind = 'pad' | 'yard' | 'mine' | 'lift-foot' | 'dish';

export interface GroundSpaceSlot {
  readonly id: string;
  readonly address: string;
  readonly kind: GroundSlotKind;
  readonly bodyId: string;
  readonly dir: Vector3;
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  readonly footprintRadiusM: Metres;
  readonly massKg: Kilograms;
  readonly powerW: Watts;
  readonly linkedWorkId?: string;
  readonly foundedMoment: Moment;
  readonly activeAtMoment: boolean;
  readonly reason: string;
}

function latLonRadToUnitDir(latRad: number, lonRad: number): Vector3 {
  const cl = Math.cos(latRad);
  return [cl * Math.cos(lonRad), cl * Math.sin(lonRad), Math.sin(latRad)];
}

// source: OURS, sizes, weights and power of pads, yards, dishes and mines
export function planSystemGroundSlots(
  system: StarSystem,
  homeBody: Body,
  record: WorldPeopleRecord,
  stations: readonly SpaceWorkRecord[],
  greatWorks: readonly GreatWorkRecord[],
  systemAddress: string,
  atMoment: Moment,
): Result<readonly GroundSpaceSlot[], SpaceWorkFault> {
  const begun = record.plan.steps.orbit.firstReachedYears, foundedMoment = begun === null ? null : momentAfterYears(record.originMoment, begun), people = foundedMoment === null ? null : makersAt(record, foundedMoment, system.spec.elements);
  if (foundedMoment === null || !people) return succeeded([]);
  if (availableMaterialsFor(people.techLevel, people.elements, false).length === 0) return unavailableWorkMaterial('ground works', people.techLevel);

  const slots: GroundSpaceSlot[] = [];
  const slotSeed = byName(people.seed, 'community', `ground-slots:${homeBody.id}`);
  const active = atMoment >= foundedMoment && elapsedYearsBetweenMoments(record.originMoment, atMoment) < record.fall.years;

  const pushSlot = (
    kind: GroundSlotKind,
    index: number,
    body: Body,
    latRad: number,
    lonRad: number,
    footprintRadiusM: Metres,
    massKg: Kilograms,
    powerW: Watts,
    reason: string,
    linkedWorkId?: string,
  ) => {
    const id = `${body.id}-${kind}-${index}`;
    slots.push({
      id,
      address: workAddress(systemAddress, body.id, id),
      kind,
      bodyId: body.id,
      dir: latLonRadToUnitDir(latRad, lonRad),
      latitudeDeg: (latRad * 180) / Math.PI,
      longitudeDeg: (((lonRad * 180) / Math.PI + 540) % 360) - 180,
      footprintRadiusM,
      massKg,
      powerW,
      linkedWorkId,
      foundedMoment,
      activeAtMoment: active,
      reason,
    });
  };

  const padCount = Math.max(1, Math.min(6, Math.round(1 + 4 * people.techLevel)));
  const baseLon = FULL_TURN_RAD * draw(slotSeed, 'pad.base-lon');
  for (let i = 0; i < padCount; i++) {
    const latRad = 0.22 * (draw(slotSeed, `pad.lat.${i}`) - 0.5);
    const lonRad = (baseLon + i * 0.42 + 0.1 * draw(slotSeed, `pad.lon.${i}`)) % FULL_TURN_RAD;
    pushSlot(
      'pad',
      i,
      homeBody,
      latRad,
      lonRad,
      clampRange(180 + 420 * people.techLevel, 160, 1200),
      2.4e6 + 6.0e6 * people.techLevel,
      1.2e6 + 4.5e6 * people.techLevel,
      `low-latitude launch and landing pad complex capturing ${homeBody.name} rotational boost`,
      stations[0]?.id,
    );
  }

  const yardCount = Math.max(1, Math.round(1 + 2 * people.techLevel));
  for (let i = 0; i < yardCount; i++) {
    const latRad = 0.26 * (draw(slotSeed, `yard.lat.${i}`) - 0.5);
    const lonRad = (baseLon + 0.03 + i * 0.42) % FULL_TURN_RAD;
    pushSlot(
      'yard',
      i,
      homeBody,
      latRad,
      lonRad,
      clampRange(320 + 900 * people.techLevel, 300, 2200),
      8.5e6 + 2.4e7 * people.techLevel,
      4.5e6 + 1.8e7 * people.techLevel,
      `booster integration and hull shipyard serving ${homeBody.name} spaceport`,
    );
  }

  for (let i = 0; i < 3; i++) {
    const latRad = 0.65 * (i === 1 ? -1 : 1) * (0.4 + 0.5 * draw(slotSeed, `dish.lat.${i}`));
    const lonRad = (baseLon + (i * FULL_TURN_RAD) / 3) % FULL_TURN_RAD;
    pushSlot(
      'dish',
      i,
      homeBody,
      latRad,
      lonRad,
      clampRange(120 + 680 * people.techLevel, 100, 1400),
      9.5e5 + 3.2e6 * people.techLevel,
      8.5e5 + 1.2e7 * people.techLevel,
      `120-degree longitude deep-space tracking and beam relay dish array (${i + 1}/3)`,
    );
  }

  for (let i = 0; i < greatWorks.length; i++) {
    const gw = greatWorks[i]!;
    if (gw.kind === 'orbital-lift') {
      const targetBody = system.bodies.find(b => b.id === gw.hostBodyId) ?? homeBody;
      pushSlot(
        'lift-foot',
        i,
        targetBody,
        0,
        gw.anchorLongitudeRad ?? 0,
        1400,
        4.8e7,
        2.4e7,
        `equatorial tether anchor terminal and climber port beneath ${gw.name}`,
        gw.id,
      );
    }
  }

  const mineBodies = [
    homeBody,
    ...system.bodies.filter(
      b =>
        b.id !== homeBody.id &&
        (b.kind === 'moon' || b.kind === 'dwarf') &&
        stations.some(s => s.placement.hostBodyId === b.id || s.placement.secondaryBodyId === b.id),
    ),
  ];
  for (let bIdx = 0; bIdx < mineBodies.length; bIdx++) {
    const body = mineBodies[bIdx]!;
    const latRad = body.id === homeBody.id ? 0.55 * (draw(slotSeed, `mine.lat.${bIdx}`) - 0.5) : 1.38;
    const lonRad = FULL_TURN_RAD * draw(slotSeed, `mine.lon.${bIdx}`);
    pushSlot(
      'mine',
      bIdx,
      body,
      latRad,
      lonRad,
      clampRange(260 + 850 * people.techLevel, 240, 2600),
      5.5e6 + 1.8e7 * people.techLevel,
      3.2e6 + 1.5e7 * people.techLevel,
      body.id === homeBody.id
        ? `propellant feedstock and alloy quarry feeding ${homeBody.name} launch yards`
        : `polar ice and regolith mine on ${body.name} supplying orbital depots`,
    );
  }

  return succeeded(slots);
}
