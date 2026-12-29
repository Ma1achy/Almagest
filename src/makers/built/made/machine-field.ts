import { succeeded } from '../../../core/result';
import type { PlaceAsked, Take } from '../../../universe/address/faces';

export const machineFields = [{
  id: 'things.machine-work', name: 'Machine work', unit: 'W', scale: 'things',
  family: 'generation', range: 'sample', colour: 'linear', shape: 'ground', state: 'used',
  finest: 'one machine', cost: 'one machine job', source: 'machines',
  reads: ['machine sites', 'part substances'], faces: ['machines'],
  async from(asked: PlaceAsked, take: Take) {
    const face = await take('machines');
    if (!face.ok) return face;
    const machines = await face.value.of(asked);
    if (!machines.ok) return machines;
    const machine = machines.value.one(asked.address);
    return machine.ok ? succeeded(() => machine.value.workW) : machine;
  },
}] as const;
