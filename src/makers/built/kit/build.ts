import { operatingLosses } from './power';
import { hold, type Held, type RefusedSupport } from './hold';
import type { Mass } from './float';
import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import { phase, rate } from '../../../universe/time/clock';
import { ageVehicle, type VehicleAge } from './life';
import type { Assembly, BuildAt, Fitting, Slots } from './parts';

export type FitFault = RefusedSupport
  | { readonly kind: 'invalid-fitting'; readonly part: string; readonly why: string }
  | { readonly kind: 'missing-fitting'; readonly part: string; readonly target: string }
  | { readonly kind: 'short-slot'; readonly slot: keyof Slots; readonly needed: number; readonly available: number }
  | { readonly kind: 'overloaded'; readonly part: string; readonly actual: number; readonly limit: number; readonly unit: 'N' | 'Pa' }
  | { readonly kind: 'unavailable-fitting'; readonly part: string; readonly why: string };

export function explainFit(fault: FitFault): string {
  switch (fault.kind) {
    case 'refused-support': return fault.says;
    case 'invalid-fitting':
    case 'unavailable-fitting': return fault.part ? fault.part + ' — ' + fault.why : fault.why;
    case 'short-slot': return `Supply ${fault.needed} ${fault.slot} for this load. Only ${fault.available} available.`;
    case 'missing-fitting': return `Connect ${fault.part} to an installed fitting in place of ${fault.target}.`;
    case 'overloaded': return `Reduce the load on ${fault.part} from ${fault.actual} to ${fault.limit} ${fault.unit} or less.`;
    default: return unhandled(fault);
  }
}

type Totals = { -readonly [K in keyof Slots]: number };
const valid = (value: number) => Number.isFinite(value) && value >= 0;

function inactive<Shape>(part: Fitting<Shape>): Fitting<Shape> {
  const disconnected = (slots: Slots): Slots => {
    const { powerW, shaftW, heatW, ...structure } = slots;
    return structure;
  };
  return { ...part, needs: disconnected(part.needs), gives: disconnected(part.gives),
    sound: undefined, lines: undefined, motor: undefined, rejectedW: undefined, thermalisedW: undefined };
}

function addSlots(total: Totals, slots: Slots) {
  for (const slot of Object.keys(slots) as (keyof Slots)[]) {
    const amount = slots[slot]!;
    if (!valid(amount)) return false;
    total[slot] = (total[slot] ?? 0) + amount;
    if (!valid(total[slot]!)) return false;
  }
  return true;
}

export function build<Shape>(parts: readonly Fitting<Shape>[], at: BuildAt):
  Result<Assembly<Shape> & { readonly service: ReadonlyMap<string, VehicleAge> }, FitFault> {
  const ids = new Set(parts.map(part => part.id));
  const needs: Totals = {}, gives: Totals = {};
  const installed: Fitting<Shape>[] = [];
  const service = new Map<string, VehicleAge>();
  const strain = new Map<string, number>();
  const lines: Array<Assembly<Shape>['lines'][number]> = [];
  let emittedW = 0;
  const sound: Array<Assembly<Shape>['sound'][number]> = [];
  let massKg = 0, lampInputW = 0, rejectedW = 0, thermalisedW = 0;
  if (!parts.length || ids.size !== parts.length || ids.has(''))
    return failed({ kind: 'invalid-fitting', part: '', why: 'Give each fitting a distinct name.' });
  for (let part of parts) {
    const { id, clearance, stress } = part;
    if (!Number.isSafeInteger(part.count) || part.count <= 0 || !valid(part.massKg ?? 0))
      return failed({ kind: 'invalid-fitting', part: id, why: 'Supply a positive count and a finite nonnegative mass.' });
    if (at.moment < at.built || part.since !== undefined && part.since > at.built)
      return failed({ kind: 'unavailable-fitting', part: id, why: 'Choose a fitting available on the construction date.' });
    if (part.materialId && at.stocks && !at.stocks.has(part.materialId))
      return failed({ kind: 'unavailable-fitting', part: id, why: 'Supply ' + part.materialId + ' or change the material.' });
    if (part.habits?.length && !part.habits.some(habit => at.habits?.has(habit)))
      return failed({ kind: 'unavailable-fitting', part: id, why: 'Choose fittings compatible with local practice.' });
    if (clearance && (!valid(clearance.widthM) || !valid(clearance.heightM) || at.body &&
      (clearance.widthM < at.body.occupiedWidthM || clearance.heightM < at.body.occupiedHeightM)))
      return failed({ kind: 'invalid-fitting', part: id, why: 'Fit the opening or place to the body.' });
    for (const slot of Object.keys(part.needs) as (keyof Slots)[]) {
      if (part.needs[slot]! > 0 && (part.gives[slot] ?? 0) > 0)
        return failed({ kind: 'invalid-fitting', part: id, why: 'Connect the ' + slot + ' load to a separate supply.' });
    }
    if (!valid(part.rejectedW ?? 0) || !valid(part.thermalisedW ?? 0) ||
      (part.thermalisedW ?? 0) > (part.needs.heatW ?? 0) + (part.rejectedW ?? 0))
      return failed({ kind: 'invalid-fitting', part: id, why: 'Include the electrical losses in the measured heat budget.' });
    let share = 1;
    if (part.service) {
      const { material, history } = part.service;
      const aged = ageVehicle(material, history, at.moment);
      if (!aged.ok) return failed({ kind: 'invalid-fitting', part: id, why: aged.error.says });
      service.set(id, aged.value);
      if (aged.value.state === 'broken-up' || aged.value.state === 'unbuilt') {
        ids.delete(id);
        continue;
      }
      if (aged.value.state !== 'working' && aged.value.state !== 'mended') part = inactive(part);
      share = aged.value.bearingThicknessM / material.thicknessM;
    }
    installed.push(part);
    rejectedW += part.rejectedW ?? 0;
    thermalisedW += part.thermalisedW ?? 0;
    massKg += part.massKg ?? 0;
    if (!valid(massKg) || !addSlots(needs, part.needs) || !addSlots(gives, part.gives))
      return failed({ kind: 'invalid-fitting', part: id, why: 'Use finite nonnegative loads and capacities.' });
    if (stress) {
      const { workingPa, limitPa, modulusPa } = stress;
      if (!valid(workingPa) || !valid(limitPa) || modulusPa !== undefined && !(valid(modulusPa) && modulusPa > 0))
        return failed({ kind: 'invalid-fitting', part: id, why: 'Supply finite stress ratings and a positive elastic modulus.' });
      if (workingPa > limitPa * share)
        return failed({ kind: 'overloaded', part: id, actual: workingPa, limit: limitPa * share, unit: 'Pa' });
      // source: Hooke's law for uniaxial elastic strain on the remaining bearing section.
      if (modulusPa !== undefined) strain.set(id, workingPa === 0 ? 0 : workingPa / share / modulusPa);
    }
    for (const joint of part.joints ?? []) {
      if (joint.toPartId === id)
        return failed({ kind: 'missing-fitting', part: id, target: joint.toPartId });
      if (!valid(joint.loadN) || !valid(joint.capacityN) || joint.loadN > joint.capacityN * share)
        return failed({ kind: 'overloaded', part: id, actual: joint.loadN, limit: joint.capacityN * share, unit: 'N' });
    }
    if (part.role === 'lamp') lampInputW += part.needs.powerW ?? 0;
    let lampW = 0;
    for (const line of part.lines ?? []) {
      const { beam, nuCenterHz, sigmaHz, totalWatts } = line;
      if (part.role !== 'lamp' || ![nuCenterHz, sigmaHz, totalWatts].every(valid) || nuCenterHz === 0 ||
        beam && (!beam.axis.every(Number.isFinite) || !Math.hypot(...beam.axis) ||
          !(beam.halfAngleRad > 0 && beam.halfAngleRad <= Math.PI)))
        return failed({ kind: 'invalid-fitting', part: id, why: 'Give the lamp a valid frequency, line width, power and beam.' });
      lampW += totalWatts;
      lines.push(line);
    }
    if (lampW > (part.needs.powerW ?? 0))
      return failed({ kind: 'invalid-fitting', part: id, why: 'Supply enough electrical power for the emitted light.' });
    emittedW += lampW;
    for (const beat of part.sound ?? []) {
      if (![beat.periodS, beat.frequencyHz, beat.durationS, beat.loudness].every(valid) ||
        beat.periodS <= 0 || beat.frequencyHz <= 0 || !Number.isFinite(beat.phase ?? 0))
        return failed({ kind: 'invalid-fitting', part: id, why: 'Supply a positive period and frequency for the sounding part.' });
      const cycle = phase(at.moment - at.built, rate(beat.periodS)) - (beat.phase ?? 0);
      sound.push({ ...beat, cycleShare: cycle - Math.floor(cycle) });
    }
  }
  for (const part of installed) for (const joint of part.joints ?? []) {
    if (!ids.has(joint.toPartId)) return failed({ kind: 'missing-fitting', part: part.id, target: joint.toPartId });
  }
  const held = new Map<string, Held>();
  const loads: Mass[] = [];
  for (const part of installed) if (part.centreM && part.massKg)
    loads.push({ name: part.id, m: part.massKg, at: part.centreM });
  let attachedKg = 0, burnerW = 0;
  for (const part of installed) if (part.foundation) {
    const reading = hold(part.foundation, massKg, loads);
    if (!reading.ok) return reading;
    held.set(part.id, reading.value);
    if (reading.value.shaftW !== undefined && !addSlots(needs, { shaftW: reading.value.shaftW }))
      return failed({ kind: 'invalid-fitting', part: part.id, why: 'Supply a finite mechanical load.' });
    attachedKg += reading.value.attachedKg ?? 0;
    burnerW += reading.value.burnerW ?? 0;
  }
  const duty = operatingLosses(installed, needs, gives, thermalisedW + emittedW);
  if (!duty.ok) return duty;
  if (duty.value.heatW > 0 && !addSlots(needs, { heatW: duty.value.heatW }))
    return failed({ kind: 'invalid-fitting', part: '', why: 'Supply finite operating losses.' });
  thermalisedW += duty.value.thermalisedW;
  for (const slot of Object.keys(needs) as (keyof Slots)[]) {
    const needed = needs[slot]!, available = gives[slot] ?? 0;
    if (needed - available > Number.EPSILON * parts.length * needed)
      return failed({ kind: 'short-slot', slot, needed, available });
  }
  massKg += attachedKg;
  if (emittedW + thermalisedW - (needs.powerW ?? 0) > Number.EPSILON * parts.length * (needs.powerW ?? 0))
    return failed({ kind: 'invalid-fitting', part: '', why: 'Exclude light leaving the assembly from the waste heat.' });
  const workW = (needs.shaftW ?? 0) + Math.max(0, (needs.powerW ?? 0) - thermalisedW);
  const heatW = (needs.heatW ?? 0) + burnerW + rejectedW;
  if (!valid(massKg) || !valid(workW + heatW))
    return failed({ kind: 'invalid-fitting', part: '', why: 'Supply a finite total mass and power budget.' });
  return succeeded({ parts: installed, held, massKg, needs, gives, workW, heatW, inputW: workW + heatW, lampInputW, strain, service, lines, sound });
}
