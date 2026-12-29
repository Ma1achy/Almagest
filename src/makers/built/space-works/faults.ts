import { failed, unhandled, type Result } from '../../../core/result';
import type {
  Kelvin,
  Kilograms,
  MetersPerSecond,
  Metres,
  Newtons,
  Pascals,
} from './units';

export type SpaceWorkFault =
  | { readonly kind: 'no-transfer-drive'; readonly deltaVMs: MetersPerSecond; readonly refusals: readonly string[] }
  | { readonly kind: 'work-material-unavailable'; readonly purpose: string; readonly techLevel: number }
  | { readonly kind: 'unknown-base'; readonly id: string }
  | { readonly kind: 'unlike-families'; readonly first: string; readonly second: string }
  | { readonly kind: 'invalid-parameter'; readonly name: string; readonly value: number }
  | { readonly kind: 'no-suitable-base'; readonly want: string; readonly reason: string }
  | { readonly kind: 'imagined-disabled'; readonly id: string; readonly brokenRule: string }
  | {
      readonly kind: 'cannot-close-rocket';
      readonly deltaVMs: MetersPerSecond;
      readonly exhaustVelocityMs: MetersPerSecond;
      readonly massRatio: number;
    }
  | { readonly kind: 'insufficient-thrust'; readonly thrustN: Newtons; readonly weightN: Newtons }
  | { readonly kind: 'sink-too-warm'; readonly radiatorK: Kelvin; readonly sinkK: Kelvin }
  | {
      readonly kind: 'material-tears-under-spin';
      readonly radiusM: Metres;
      readonly limitRadiusM: Metres;
      readonly materialId: string;
      readonly neededStrengthPa: Pascals;
    }
  | { readonly kind: 'spin-unstable'; readonly inertiaRatio: number; readonly radiusM: Metres; readonly lengthM: Metres }
  | {
      readonly kind: 'tether-tears';
      readonly bodyId: string;
      readonly taperRatio: number;
      readonly maxTaperRatio: number;
      readonly materialId: string;
      readonly neededStrengthPa: Pascals;
    }
  | { readonly kind: 'no-synchronous-orbit'; readonly bodyId: string; readonly syncRadiusM: Metres; readonly hillRadiusM: Metres; readonly bodyRadiusM: Metres }
  | { readonly kind: 'no-room-to-orbit'; readonly bodyId: string; readonly leastRadiusM: Metres; readonly mostRadiusM: Metres }
  | { readonly kind: 'inside-roche-limit'; readonly bodyId: string; readonly orbitRadiusM: Metres; readonly rocheRadiusM: Metres }
  | { readonly kind: 'insufficient-system-mass'; readonly workKind: string; readonly neededKg: Kilograms; readonly availableKg: Kilograms }
  | { readonly kind: 'insufficient-power'; readonly workKind: string; readonly neededW: number; readonly availableW: number }
  | { readonly kind: 'statite-too-heavy'; readonly neededArealKgM2: number; readonly minFilmKgM2: number }
  | { readonly kind: 'rigid-shell-buckles'; readonly radiusM: Metres; readonly compressiveStressPa: Pascals; readonly reason: string }
  | { readonly kind: 'ability-shut'; readonly abilityId: string; readonly reason: string }
  | { readonly kind: 'grip-overloaded'; readonly loadN: Newtons; readonly capacityN: Newtons }
  | { readonly kind: 'made-core-fault'; readonly line: string; readonly reason: string }
  | { readonly kind: 'unknown-address'; readonly address: string; readonly reason: string };

export function unavailableWorkMaterial(purpose: string, techLevel: number): Result<never, Extract<SpaceWorkFault, { kind: 'work-material-unavailable' }>> {
  return failed({ kind: 'work-material-unavailable', purpose, techLevel });
}

export function describeSpaceWorkFault(fault: SpaceWorkFault): string {
  switch (fault.kind) {
    case 'no-transfer-drive':
      return `No available drive closes ${Math.round(fault.deltaVMs)} m/s. ${fault.refusals.join('. ')}`;
    case 'work-material-unavailable':
      return `The makers have no material for ${fault.purpose} at craft level ${fault.techLevel.toFixed(2)}`;
    case 'unknown-base':
      return `No base design is called ${fault.id}`;
    case 'unlike-families':
      return `${fault.first} and ${fault.second} belong to different work families`;
    case 'invalid-parameter':
      return `Parameter ${fault.name} cannot be ${fault.value}`;
    case 'no-suitable-base':
      return `No base fits want ${fault.want}: ${fault.reason}`;
    case 'imagined-disabled':
      return `${fault.id} requires imagined physics or material (${fault.brokenRule})`;
    case 'cannot-close-rocket':
      return `Drive with exhaust ${Math.round(fault.exhaustVelocityMs)} m/s cannot close ${Math.round(fault.deltaVMs)} m/s (mass ratio ${fault.massRatio.toExponential(2)})`;
    case 'insufficient-thrust':
      return `Thrust ${Math.round(fault.thrustN)} N cannot lift weight ${Math.round(fault.weightN)} N`;
    case 'sink-too-warm':
      return `Radiator at ${Math.round(fault.radiatorK)} K cannot cool into ${Math.round(fault.sinkK)} K surroundings`;
    case 'material-tears-under-spin':
      return `${fault.materialId} tears at spin radius ${Math.round(fault.radiusM)} m (limit ${Math.round(fault.limitRadiusM)} m; needs ${fault.neededStrengthPa.toExponential(2)} Pa)`;
    case 'spin-unstable':
      return `Single spinning drum tumbles with inertia ratio ${fault.inertiaRatio.toFixed(2)} (radius ${Math.round(fault.radiusM)} m, length ${Math.round(fault.lengthM)} m)`;
    case 'tether-tears':
      return `Lift tether on ${fault.bodyId} with ${fault.materialId} tears (taper ${fault.taperRatio.toExponential(2)} > ${fault.maxTaperRatio}; needs ${fault.neededStrengthPa.toExponential(2)} Pa)`;
    case 'no-synchronous-orbit':
      return `${fault.bodyId} has no stable synchronous orbit (sync ${Math.round(fault.syncRadiusM)} m, radius ${Math.round(fault.bodyRadiusM)} m, Hill ${Math.round(fault.hillRadiusM)} m)`;
    case 'no-room-to-orbit':
      return `${fault.bodyId} holds nothing on an orbit over ${Math.round(fault.mostRadiusM)} m, and its air or ground reaches to ${Math.round(fault.leastRadiusM)} m`;
    case 'inside-roche-limit':
      return `Target orbit ${Math.round(fault.orbitRadiusM)} m around ${fault.bodyId} lies inside Roche limit ${Math.round(fault.rocheRadiusM)} m`;
    case 'insufficient-system-mass':
      return `${fault.workKind} requires ${fault.neededKg.toExponential(2)} kg, exceeding system mineable mass ${fault.availableKg.toExponential(2)} kg`;
    case 'insufficient-power':
      return `${fault.workKind} asks for ${fault.neededW.toExponential(2)} W, and its makers have ${fault.availableW.toExponential(2)} W for it`;
    case 'statite-too-heavy':
      return `Statite mirror needs ${fault.neededArealKgM2.toExponential(2)} kg/m2, lighter than minimum film ${fault.minFilmKgM2.toExponential(2)} kg/m2`;
    case 'rigid-shell-buckles':
      return `Rigid Dyson shell at ${fault.radiusM.toExponential(2)} m fails (${fault.compressiveStressPa.toExponential(2)} Pa): ${fault.reason}`;
    case 'ability-shut':
      return `Technology ability ${fault.abilityId} is shut: ${fault.reason}`;
    case 'grip-overloaded':
      return `Held load ${Math.round(fault.loadN)} N exceeds maker grip capacity ${Math.round(fault.capacityN)} N`;
    case 'made-core-fault':
      return `Made core rejected '${fault.line}': ${fault.reason}`;
    case 'unknown-address':
      return `Unknown space work address '${fault.address}': ${fault.reason}`;
    default:
      return unhandled(fault);
  }
}
