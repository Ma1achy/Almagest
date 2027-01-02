import { broken, succeeded, type Result } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import type { Peoples } from '../../../../makers/built/settlements/gives';
import type { WorldCivilisation, WorldRegionPatch } from '../../../../makers/built/settlements/world';
import type { AnswerFault } from '../../../../universe/address/faces';
import { answerWords } from '../../../simulate/settlements/face-fault';
import { noBodyPlan } from '../at-body';

interface Reading {
  readonly address: string;
  result?: Result<WorldRegionPatch, AnswerFault>;
}

export function regionRoutes(wake: () => void) {
  const worlds = new WeakMap<WorldCivilisation, Map<number, Reading>>();
  const visible = new Set<Reading>();

  return {
    forWorld(world: WorldCivilisation, people: Peoples) {
      let held = worlds.get(world);
      if (!held) worlds.set(world, held = new Map());
      const readings = held;

      async function open(region: WorldRegionPatch, reading: Reading): Promise<void> {
        const found = await noBodyPlan(people.world?.({ region: region.index }), 'regional settlement routes');
        reading.result = found.ok
          ? succeeded(found.value.regions.find(item => item.index === region.index) ?? broken('Routing preserves the requested region'))
          : found;
        wake();
      }

      return (region: WorldRegionPatch, request = true): WorldRegionPatch | undefined => {
        let reading = readings.get(region.index);
        if (!reading && !request) return undefined;
        if (!reading) {
          reading = { address: region.regionAddress };
          readings.set(region.index, reading);
          heard(open(region, reading), 'Reading routes at ' + region.regionAddress);
        }
        visible.add(reading);
        return reading.result?.ok ? reading.result.value : undefined;
      };
    },
    begin() { visible.clear(); },
    get late() { return [...visible].filter(reading => !reading.result).map(reading => reading.address); },
    get faults() {
      return [...visible].flatMap(({ address, result }) => result && !result.ok ? [address + ' ' + answerWords(result.error)] : []);
    },
  };
}
