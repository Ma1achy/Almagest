import type { CivilisationSnapshot, WorldCauses, WorldPeopleRecord } from '../settlements/people';
import { kelvinToCelsius, type Ratio } from '../settlements/units';
import { netStagesOf } from './stages';
import type { KeeperKind, NetKindId } from './types';

export interface PeopleNetChoice {
  readonly peopleId: string;
  readonly medium: 'air' | 'water';
  readonly activeKinds: readonly NetKindId[];
  readonly usesLamps: boolean;
  readonly canBurnFuel: boolean;
  readonly pipesAir: boolean;
  readonly pipesSound: boolean;
  readonly pipesDaylight: boolean;
  readonly needsDistrictHeat: boolean;
  readonly needsHabitatDome: boolean;
  readonly needsFloodDykes: boolean;
  readonly defaultKeeper: KeeperKind;
  readonly waterPerHeadLps: number;
  readonly wastePerHeadLps: number;
  readonly powerPerHeadKW: number;
  readonly heatPerHeadKW: number;
  readonly fuelPerHeadKW: number;
  readonly messagesPerHeadKbps: number;
  readonly airPerHeadLps: number;
  readonly reasons: readonly string[];
}

export function choosePeopleNetSuite(
  record: WorldPeopleRecord,
  causes: WorldCauses,
  snapshot: CivilisationSnapshot,
): PeopleNetChoice {
  const people = record.baseRecord;
  const stages = netStagesOf(record, snapshot.elapsedYears);
  const reasons: string[] = [];
  const sightless = people.senses.sight <= 0.01 || people.senses.bandNm[1] <= 0;
  const highSound = people.senses.sound >= 0.35;
  const isSeaPeople = people.environment.medium === 'water';
  const unbreathableSurface =
    !isSeaPeople && (causes.pressurePa < 2.5e4 || causes.oxygenFraction < 0.08);
  const canBurnFuel =
    !isSeaPeople && causes.oxygenFraction >= 0.10 && causes.pressurePa >= 1.5e4;

  const usesLamps = !sightless && people.powerPerHeadW > 0;
  if (sightless) {
    reasons.push('people of the dark has zero sight and needs no lamps');
  }

  const pipesAir = isSeaPeople || unbreathableSurface;
  if (isSeaPeople) {
    reasons.push('people of the sea pipes oxygenated air and clean current to nurseries and halls');
  } else if (unbreathableSurface) {
    reasons.push('thin or low-oxygen air requires piped breathable air');
  }

  const pipesSound = sightless || highSound;
  if (pipesSound) {
    reasons.push('sound-oriented people lays tuned stone and glass ducts for acoustic messages');
  }

  const hasElectric = stages.has('electric');
  const hasSteam = stages.has('steam');
  const hasMasonry = stages.has('cities');
  const hasFarming = stages.has('farming');

  const glassSkill = Math.max(snapshot.craft.glass, people.craft.glass);
  const pipesDaylight =
    !sightless &&
    !isSeaPeople &&
    people.senses.sight >= 0.72 &&
    glassSkill >= 0.28 &&
    (hasMasonry || people.craft.stone >= 0.5) &&
    (!hasElectric || people.sacred.highGround >= 0.8);
  if (pipesDaylight) {
    reasons.push('keen-sighted masonry culture with glass pipes daylight from roof mirror masts');
  }

  const worldTempC = kelvinToCelsius(causes.temperatureK);
  const comfortMinC = people.environment.tempRangeC[0];
  const needsDistrictHeat =
    !isSeaPeople && (worldTempC < comfortMinC + 10 || worldTempC < 11);
  if (needsDistrictHeat) {
    reasons.push(`mean warmth ${worldTempC.toFixed(1)} C requires shared heat mains or thermal stores`);
  }

  const needsHabitatDome = unbreathableSurface || worldTempC < -35 || worldTempC > 65;
  const needsFloodDykes = !isSeaPeople && (causes.waterShare >= 0.55 || causes.rainMYr >= 1.5);

  const activeKinds: NetKindId[] = [];
  if (canBurnFuel || snapshot.craft.beyond >= 0.35) {
    activeKinds.push('fuel');
  } else {
    reasons.push('underwater medium without combustion skips burned-fuel nets');
  }

  const hasMechanicalOrElectricPower =
    hasElectric || hasSteam || (hasFarming && snapshot.craft.wood >= 0.3) || isSeaPeople || snapshot.craft.beyond >= 0.2;
  if (hasMechanicalOrElectricPower) {
    activeKinds.push('power');
  }

  activeKinds.push('water');
  if (hasFarming || snapshot.urbanShare >= 0.08) {
    activeKinds.push('waste');
  }
  if (needsDistrictHeat) {
    activeKinds.push('heat');
  }
  if (pipesAir) {
    activeKinds.push('air');
  }
  if (pipesDaylight) {
    activeKinds.push('light');
  }
  if (pipesSound) {
    activeKinds.push('sound');
  }
  activeKinds.push('messages', 'ways');

  if (needsHabitatDome || needsFloodDykes || people.society.warRisk >= 0.12 || hasMasonry) {
    activeKinds.push('walls');
  }
  activeKinds.push('keeping');

  const defaultKeeper: KeeperKind = !snapshot.alive
    ? 'abandoned'
    : snapshot.craft.beyond >= 0.9
      ? 'automated'
      : people.society.planningOrder >= 0.72
        ? 'crown'
        : people.society.planningOrder >= 0.42
          ? 'civic'
          : 'guild';

  // source: domestic water ~ 25 L/day early to ~ 160 L/day piped (= 0.00029 to 0.00185 L/s per head), scaled with irrigation.
  const pipedFactor: Ratio = hasElectric ? 1.0 : hasSteam ? 0.7 : hasMasonry ? 0.38 : 0.18;
  const waterPerHeadLps = (0.00035 + 0.0015 * pipedFactor) * (1 + 0.8 * people.food.irrigationShare);
  const wastePerHeadLps = waterPerHeadLps * 0.78;
  const lampReduction = usesLamps ? 1.0 : 0.72;
  const powerPerHeadKW = Math.max(0.02, (snapshot.powerPerHeadW / 1000) * 0.42 * lampReduction);
  const heatPerHeadKW = needsDistrictHeat ? Math.max(0.15, (286 - Math.min(285, causes.temperatureK)) * 0.06) : 0;
  const fuelPerHeadKW = canBurnFuel
    ? Math.max(0.08, heatPerHeadKW * 1.15 + (hasSteam ? powerPerHeadKW * 0.85 : 0.05))
    : 0;
  const messagesPerHeadKbps = hasElectric ? 12.0 : hasSteam ? 0.04 : 0.0002;
  const airPerHeadLps = pipesAir ? 0.014 : 0;

  return {
    peopleId: people.id,
    medium: people.environment.medium,
    activeKinds,
    usesLamps,
    canBurnFuel,
    pipesAir,
    pipesSound,
    pipesDaylight,
    needsDistrictHeat,
    needsHabitatDome,
    needsFloodDykes,
    defaultKeeper,
    waterPerHeadLps,
    wastePerHeadLps,
    powerPerHeadKW,
    heatPerHeadKW,
    fuelPerHeadKW,
    messagesPerHeadKbps,
    airPerHeadLps,
    reasons,
  };
}
