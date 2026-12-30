import { byName } from '../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../core/result';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { Vector3 } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import type { SpaceDesignBase } from './design/bases';
import { chooseDesign } from './design/choose';
import { bestMaterialForTension, type StructuralMaterial } from './design/materials';
import type { PeopleSmallFace } from './design/people-face';
import { rocketFittings, solveRocketBudget, type SolvedRocketBudget } from './design/propulsion';
import { availableDrivesFor } from './design/propulsion/drives';
import { describeSpaceWorkFault, unavailableWorkMaterial, type SpaceWorkFault } from './faults';
import type { Kelvin, Kilograms, Metres, MetersPerSecond, Seconds } from './units';
import { jetPowerW } from '../kit/power';
import type { Answer } from '../../../universe/address/faces';

export interface ShipNeed {
  readonly from: PlaceKey;
  readonly to: PlaceKey;
  readonly payloadKg: Kilograms;
  readonly crew: number;
}

export interface TransferDemand {
  readonly burnDeltaVMs: MetersPerSecond;
  readonly burnDurationS: Seconds;
  readonly surfaceLaunch: boolean;
  readonly surfaceGravityMs2: number;
  readonly sinkTempK: Kelvin;
}

export interface FlightPoint {
  readonly moment: Moment;
  readonly positionM: Vector3;
  readonly velocityMps: Vector3;
  readonly piece: string;
}

export interface TransferLeg {
  readonly from: { readonly bodyId: string; readonly heightM?: Metres; readonly surface: boolean };
  readonly toBodyId: string;
  readonly reference: PlaceKey;
  readonly departure: FlightPoint;
  readonly arrival: FlightPoint;
  readonly burnDeltaVMs: number;
  readonly peakMeanAccelerationMs2: number;
  at(moment: Moment): Answer<FlightPoint>;
}

export interface ShipConstruction extends ShipNeed, TransferDemand {
  readonly design: Pick<SpaceDesignBase, 'id' | 'name' | 'recipe' | 'author'>;
  readonly material: StructuralMaterial;
  readonly budget: SolvedRocketBudget;
  readonly exhaustEnergyJ: number;
}

export interface ShipFlight extends ShipConstruction {
  readonly departure: FlightPoint;
  readonly arrival: FlightPoint;
  readonly reference: PlaceKey;
}

export interface ShipRoundTrip {
  readonly carrier: ShipConstruction;
  readonly outbound: TransferLeg;
  readonly inbound: TransferLeg;
}

export function sizeShip(need: ShipNeed, leg: TransferDemand, people: PeopleSmallFace, at: Moment, imagined: boolean): Result<ShipConstruction, SpaceWorkFault> {
  if (!(Number.isFinite(need.payloadKg) && need.payloadKg > 0)) return failed({ kind: 'invalid-parameter', name: 'payload in kilograms', value: need.payloadKg });
  if (!(Number.isSafeInteger(need.crew) && need.crew >= 0)) return failed({ kind: 'invalid-parameter', name: 'crew count', value: need.crew });
  const material = bestMaterialForTension(people.techLevel, people.elements, imagined, people.joinStyle);
  if (!material) return unavailableWorkMaterial('ship hull', people.techLevel);
  const drives = availableDrivesFor(people.techLevel, people.elements, imagined, leg.surfaceLaunch).filter(drive => drive.energySource === 'propellant');
  if (!drives.length) return unavailableWorkMaterial('propulsion from stocked elements alone', people.techLevel);

  const seed = byName(people.seed, 'individual', JSON.stringify([need.from, need.to, String(at), need.payloadKg, need.crew]));
  const base = chooseDesign('ship', 'carry', need.crew, people, seed, imagined);
  if (!base.ok) return base;

  const ask = {
    deltaVMs: leg.burnDeltaVMs, burnDurationS: leg.burnDurationS, sinkTempK: leg.sinkTempK,
    surfaceGravityMs2: leg.surfaceGravityMs2, surfaceLaunch: leg.surfaceLaunch,
    payloadKg: need.payloadKg + need.crew * people.bodyMassKg, stages: 1, ...rocketFittings(people.techLevel),
  };
  let budget: SolvedRocketBudget | undefined;
  const refusals: string[] = [];
  for (const drive of drives) {
    const solved = solveRocketBudget(drive, ask, imagined);
    if (!solved.ok) refusals.push(drive.name + ' — ' + describeSpaceWorkFault(solved.error));
    else if (!budget || solved.value.startMassKg < budget.startMassKg) budget = solved.value;
  }
  if (!budget) return failed({ kind: 'no-transfer-drive', deltaVMs: leg.burnDeltaVMs, refusals });
  const { id, name, recipe, author } = base.value;
  const meanThrustN = budget.deliveredMomentumNs / leg.burnDurationS;
  const exhaustEnergyJ = jetPowerW(meanThrustN, budget.exhaustVelocityMs) * leg.burnDurationS;
  return succeeded({ ...need, ...leg, design: { id, name, recipe, author }, material, budget, exhaustEnergyJ });
}
