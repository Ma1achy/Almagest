import type { NumberRamp } from '../../../makers/cosmos/galaxy/obs';
import {
  distanceFromPrimaryStarM,
  type GroundSlotKind,
  type SystemSpaceWorks,
} from '../../../makers/built/space-works';
import { bodyOf, type StarSystem, type Vector3 } from '../../../universe/systems/record';

export type SpacePeopleMapScale =
  | { readonly of: 'amount'; readonly low: number; readonly high: number; readonly log?: true; readonly ramp?: NumberRamp; readonly steps?: number }
  | { readonly of: 'signed'; readonly most: number; readonly steps?: number }
  | { readonly of: 'kinds'; readonly names: readonly string[]; readonly colours?: readonly (readonly [number, number, number])[] };

export interface SpacePeopleMapSpot {
  readonly at: Vector3;
  readonly kind: number;
  readonly wide?: number;
  readonly says?: string;
}

export interface SpaceWorksPeopleWorldMap {
  readonly id: string;
  readonly name: string;
  readonly group: 'People';
  readonly unit: string;
  readonly scale: SpacePeopleMapScale;
  read(dir: Vector3, at?: number): number;
  readonly spots?: { readonly names: readonly string[]; all(at?: number): Iterable<SpacePeopleMapSpot> };
  says?(dir: Vector3, at?: number): string | undefined;
}

const SLOT_KIND_NAMES = ['None', 'Launch pad', 'Shipyard', 'Mine', 'Lift foot', 'Tracking dish'] as const;
const SLOT_KIND_CODE: Readonly<Record<GroundSlotKind, number>> = {
  pad: 1,
  yard: 2,
  mine: 3,
  'lift-foot': 4,
  dish: 5,
};

function greatCircleDistM(a: Vector3, b: Vector3, radiusM: number): number {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  return Math.acos(dot) * radiusM;
}

export function buildSpaceWorksPeopleMaps(
  system: StarSystem,
  systemWorks: SystemSpaceWorks | null | undefined,
  bodyId: string,
): readonly SpaceWorksPeopleWorldMap[] {
  if (!systemWorks || !systemWorks.present) return [];
  const body = bodyOf(system, bodyId);
  if (!body) return [];

  const bodySlots = systemWorks.groundSlots.filter(s => s.bodyId === bodyId);
  const bodyStations = systemWorks.stations.filter(
    st =>
      (st.record.placement.hostBodyId === bodyId || st.record.placement.secondaryBodyId === bodyId) &&
      st.lifecycle.stage !== 'not-yet-begun' &&
      st.lifecycle.stage !== 'fallen',
  );
  const bodyGreatWorks = systemWorks.greatWorks.filter(
    gw => gw.record.hostBodyId === bodyId && gw.state.status !== 'not-yet-begun',
  );

  if (bodySlots.length === 0 && bodyStations.length === 0 && bodyGreatWorks.length === 0 && systemWorks.dimmedShare <= 0) {
    return [];
  }

  const groundSlotsMap: SpaceWorksPeopleWorldMap = {
    id: 'people-space-slots',
    name: 'Spaceport and lift slots',
    group: 'People',
    unit: '',
    scale: {
      of: 'kinds',
      names: SLOT_KIND_NAMES,
    },
    read(dir) {
      let bestCode = 0;
      let bestDist = Infinity;
      for (const slot of bodySlots) {
        const d = greatCircleDistM(dir, slot.dir, body.radius);
        const reach = Math.max(slot.footprintRadiusM * 25, body.radius * 0.035);
        if (d <= reach && d < bestDist) {
          bestDist = d;
          bestCode = SLOT_KIND_CODE[slot.kind];
        }
      }
      return bestCode;
    },
    spots: {
      names: ['Launch pad', 'Shipyard', 'Mine', 'Lift foot', 'Tracking dish'],
      *all() {
        for (const slot of bodySlots) {
          yield {
            at: slot.dir,
            kind: SLOT_KIND_CODE[slot.kind] - 1,
            wide: Math.max(0.008, slot.footprintRadiusM / body.radius),
            says: `${slot.kind} (${slot.id}): ${slot.reason}`,
          };
        }
      },
    },
    says(dir) {
      for (const slot of bodySlots) {
        if (greatCircleDistM(dir, slot.dir, body.radius) <= Math.max(slot.footprintRadiusM * 12, body.radius * 0.02)) {
          return `${slot.kind}: ${slot.reason}`;
        }
      }
      return undefined;
    },
  };

  const orbitalCoverMap: SpaceWorksPeopleWorldMap = {
    id: 'people-orbital-traffic',
    name: 'Orbital station and relay cover',
    group: 'People',
    unit: 'passes/day',
    scale: {
      of: 'amount',
      low: 0,
      high: Math.max(8, bodyStations.length * 16),
      ramp: 'sea',
    },
    read(dir) {
      const latRad = Math.asin(Math.max(-1, Math.min(1, dir[2])));
      const absLat = Math.abs(latRad);
      let passesPerDay = 0;
      for (const st of bodyStations) {
        const inc = Math.abs(st.record.placement.orbit.inc);
        const maxLatCovered = Math.min(Math.PI * 0.5, inc + Math.acos(body.radius / Math.max(body.radius * 1.01, st.lifecycle.currentOrbitalRadiusM)));
        if (absLat <= maxLatCovered) {
          const orbitsPerDay = 86400 / Math.max(600, st.record.placement.periodS);
          passesPerDay += orbitsPerDay * st.lifecycle.intactShare;
        }
      }
      return passesPerDay;
    },
  };

  const starDistM = distanceFromPrimaryStarM(system, body);
  const baseSolarFluxWm2 = systemWorks.naturalStarLuminosityW / (4 * Math.PI * Math.max(1e7, starDistM) ** 2);
  let shadeFactor = -systemWorks.dimmedShare;
  for (const gw of bodyGreatWorks) {
    shadeFactor += (gw.record.lightChange ?? 0) * gw.state.builtShare * gw.state.intactShare;
  }

  const insolationDeltaMap: SpaceWorksPeopleWorldMap = {
    id: 'people-insolation-works',
    name: 'Shade and mirror sunlight shift',
    group: 'People',
    unit: 'W/m²',
    scale: {
      of: 'signed',
      most: Math.max(10, Math.round(baseSolarFluxWm2 * 0.25)),
    },
    read(dir) {
      const cosLat = Math.sqrt(Math.max(0, 1 - dir[2] * dir[2]));
      return baseSolarFluxWm2 * shadeFactor * (0.25 + 0.75 * cosLat) * 0.25;
    },
  };

  return [groundSlotsMap, orbitalCoverMap, insolationDeltaMap];
}

export interface SpaceWorksRegisterField {
  readonly id: string;
  readonly name: string;
  readonly group: 'People';
  readonly unit: string;
  readonly scale: 'system' | 'planet';
  readonly family: 'physics' | 'generation';
  readonly shape: 'system' | 'body';
  readonly state: 'used';
  readonly source: string;
  readSystem(works: SystemSpaceWorks | null | undefined): number;
}

export const spaceWorksRegisterFields: readonly SpaceWorksRegisterField[] = [
  {
    id: 'system.peopleDimming',
    name: 'Starlight dimmed by collector swarms',
    group: 'People',
    unit: 'share',
    scale: 'system',
    family: 'physics',
    shape: 'system',
    state: 'used',
    source: 'evaluateSystemSpaceWorks → swarm and station interception',
    readSystem: w => (w && w.present ? w.dimmedShare : 0),
  },
  {
    id: 'system.peopleWasteHeat',
    name: 'Infrared waste heat of space works',
    group: 'People',
    unit: 'W',
    scale: 'system',
    family: 'physics',
    shape: 'system',
    state: 'used',
    source: 'evaluateSystemSpaceWorks → black-body radiator and swarm balance',
    readSystem: w => (w && w.present ? w.totalWasteHeatW : 0),
  },
  {
    id: 'system.peopleBuiltMass',
    name: 'Mass built in orbit and great works',
    group: 'People',
    unit: 'kg',
    scale: 'system',
    family: 'generation',
    shape: 'system',
    state: 'used',
    source: 'evaluateSystemSpaceWorks → stations, great works and ground slots',
    readSystem: w => (w && w.present ? w.totalBuiltMassKg : 0),
  },
  {
    id: 'planet.peopleGroundSlots',
    name: 'Spaceport pads, yards, mines, lift feet and dishes',
    group: 'People',
    unit: 'count',
    scale: 'planet',
    family: 'generation',
    shape: 'body',
    state: 'used',
    source: 'planSystemGroundSlots → ground-side settlement slots',
    readSystem: w => (w && w.present ? w.groundSlots.length : 0),
  },
];
