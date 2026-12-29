import type { SystemSpaceWorks } from '../../../makers/built/space-works/levels';

export function stationCatalogue(works: SystemSpaceWorks) {
  return works.stations.filter(({ lifecycle }) => lifecycle.stage !== 'not-yet-begun')
    .map(({ record, lifecycle, orbitState, activeMassKg }) => ({
      id: record.id, address: record.address, name: record.name, family: record.family,
      hostBodyId: record.placement.hostBodyId, stage: lifecycle.stage, activeMassKg,
      positionM: orbitState.systemPositionM, why: lifecycle.why,
    }));
}
