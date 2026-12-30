import { astronomicalUnitM } from '../../../core/physics/constants';
import {
  auditSpaceBase,
  describeSpaceWorkFault,
  findSpaceBaseById,
  listAllSpaceBases,
  querySwarmCollectorByAddress,
  type SystemSpaceWorks,
} from '../../../makers/built/space-works';
import type { StarSystem } from '../../../universe/systems/record';
import {
  dissectSpaceWork,
  inspectWorkTimeline,
} from './debug';
import { stationCatalogue } from './stations';
import type { SpaceWorksCostReport } from '../../run/level/cost';

export type SpaceWorksVerbAction =
  | 'summary'
  | 'stations'
  | 'apart'
  | 'timeline'
  | 'swarm'
  | 'ground'
  | 'bases'
  | 'audit';

export interface SpaceWorksVerbRequest {
  readonly action: SpaceWorksVerbAction;
  readonly target?: string;
  readonly allowImagined?: boolean;
}

export interface SpaceWorksVerbResponse {
  readonly ok: boolean;
  readonly action: SpaceWorksVerbAction;
  readonly data: unknown;
  readonly why: readonly string[];
}

export function runSpaceWorksVerb(
  request: SpaceWorksVerbRequest,
  system: StarSystem | null,
  systemWorks: SystemSpaceWorks | null,
  costReport?: SpaceWorksCostReport,
): SpaceWorksVerbResponse {
  if (request.action === 'bases') {
    if (!request.target) {
      const all = listAllSpaceBases();
      return {
        ok: true,
        action: 'bases',
        data: {
          count: all.length,
          bases: all.map(b => ({
            id: b.id,
            name: b.name,
            family: b.family,
            sourceGroup: b.sourceGroup,
            peopleId: b.peopleId,
            wants: b.wants,
            imagined: b.imagined,
          })),
        },
        why: [`${all.length} unmutated hand-designed bases available across station, ship, instrument, great-work and alien-machine families`],
      };
    }

    const firstLookup = findSpaceBaseById(request.target);
    if (!firstLookup.ok) {
      return {
        ok: false,
        action: 'bases',
        data: null,
        why: [describeSpaceWorkFault(firstLookup.error)],
      };
    }

    return {
      ok: true,
      action: 'bases',
      data: firstLookup.value,
      why: [firstLookup.value.summary],
    };
  }

  if (request.action === 'audit') {
    const allowImagined = request.allowImagined ?? false;
    const targets = request.target
      ? (() => {
          const one = findSpaceBaseById(request.target);
          return one.ok ? [one.value] : [];
        })()
      : listAllSpaceBases();
    if (request.target && targets.length === 0) {
      return { ok: false, action: 'audit', data: null, why: [`No base design is called ${request.target}`] };
    }
    const reports = targets.map(b => {
      const rep = auditSpaceBase(b, allowImagined);
      return {
        baseId: rep.baseId,
        family: rep.family,
        sourceGroup: rep.sourceGroup,
        imagined: rep.imagined,
        ok: rep.result.ok,
        reason: rep.result.ok
          ? `passes (${rep.result.value.parts.length} parts, ${Math.round(rep.result.value.powerGeneratedW / 1000)} kW)`
          : describeSpaceWorkFault(rep.result.error),
      };
    });
    const passed = reports.filter(r => r.ok).length;
    return {
      ok: true,
      action: 'audit',
      data: {
        allowImagined,
        total: reports.length,
        passed,
        refusedWithReason: reports.length - passed,
        reports,
      },
      why: [`${passed}/${reports.length} bases pass with allowImagined=${String(allowImagined)}; ${reports.length - passed} refused with reason`],
    };
  }

  if (!systemWorks || !systemWorks.present) {
    return {
      ok: true,
      action: request.action,
      data: { present: false },
      why: ['peoples are off or absent in this system at the current settings'],
    };
  }

  switch (request.action) {
    case 'summary':
      return {
        ok: true,
        action: 'summary',
        data: {
          systemAddress: systemWorks.systemAddress,
          moment: systemWorks.moment.toString(),
          present: true,
          peoples: systemWorks.peoples.map(p => ({
            id: p.id,
            name: p.name,
            medium: p.medium,
            techLevel: p.techLevel,
            kardashev: p.kardashev,
            active: p.activeAtMoment,
          })),
          stations: systemWorks.stations.length,
          greatWorks: systemWorks.greatWorks.map(gw => ({
            id: gw.record.id,
            kind: gw.record.kind,
            status: gw.state.status,
            builtShare: gw.state.builtShare,
            massKg: gw.state.activeMassKg,
          })),
          swarmShells: systemWorks.swarmShells.length,
          groundSlots: systemWorks.groundSlots.length,
          massBudget: {
            builtKg: systemWorks.totalBuiltMassKg,
            availableKg: systemWorks.availableSystemMassKg,
            uncommittedKg: systemWorks.uncommittedSystemMassKg,
          },
          lightAndHeat: {
            naturalStarLuminosityW: systemWorks.naturalStarLuminosityW,
            visibleStarLuminosityW: systemWorks.visibleStarLuminosityW,
            dimmedStarlightW: systemWorks.totalDimmedStarlightW,
            dimmedShare: systemWorks.dimmedShare,
            wasteHeatW: systemWorks.totalWasteHeatW,
          },
          systemKardashev: systemWorks.systemKardashev,
          refusals: systemWorks.refusals.map(r => ({
            item: r.item,
            why: describeSpaceWorkFault(r.fault),
          })),
          cost: costReport ?? null,
        },
        why: [
          ...systemWorks.stations.map(s => `${s.record.id}: ${s.lifecycle.why}`),
          ...systemWorks.greatWorks.map(g => `${g.record.id}: ${g.state.why}`),
        ],
      };

    case 'stations':
      return { ok: true, action: 'stations', data: { stations: stationCatalogue(systemWorks) }, why: [] };

    case 'apart':
    case 'timeline': {
      const action = request.action;
      const target = request.target;
      const matches = target ? systemWorks.stations.filter(s => [s.record.id, s.record.address, s.record.name].includes(target)) : [];
      if (matches.length > 1) return { ok: false, action, data: null, why: ['Several works share that name. Give a work address.'] };
      const picked = target ? matches[0] : systemWorks.stations[0];
      if (!picked) {
        return {
          ok: false,
          action,
          data: null,
          why: [target ? `no station work matches ${target}` : 'no stations built in this system'],
        };
      }
      if (action === 'apart') {
        const dissected = dissectSpaceWork(picked.record, systemWorks.moment);
        return {
          ok: true,
          action: 'apart',
          data: dissected,
          why: dissected.parts.map(p => `${p.id} (${p.kind}): ${p.reason}`),
        };
      }
      const tl = inspectWorkTimeline(picked.record);
      return {
        ok: true,
        action: 'timeline',
        data: tl,
        why: tl.events.map(e => `+${e.offsetYears.toFixed(1)} yr [${e.stage}] ${e.label}: ${e.reason}`),
      };
    }

    case 'swarm': {
      if (request.target && request.target.includes('/collector/')) {
        if (!system) return { ok: false, action: 'swarm', data: null, why: ['Dated collector positions are not in yet'] };
        const col = querySwarmCollectorByAddress(system, systemWorks, request.target);
        if (!col.ok) {
          return { ok: false, action: 'swarm', data: null, why: [describeSpaceWorkFault(col.error)] };
        }
        return {
          ok: true,
          action: 'swarm',
          data: col.value,
          why: [
            col.value.built
              ? `collector ${col.value.collectorIndex} on shell ${col.value.shellIndex} intercepts ${(col.value.powerW / 1e6).toFixed(2)} MW at ${Math.round(col.value.temperatureK)} K`
              : `collector slot ${col.value.collectorIndex} on shell ${col.value.shellIndex} is not yet built at this moment`,
          ],
        };
      }
      return {
        ok: true,
        action: 'swarm',
        data: {
          shellCount: systemWorks.swarmShells.length,
          totalDimmedStarlightW: systemWorks.totalDimmedStarlightW,
          dimmedShare: systemWorks.dimmedShare,
          shells: systemWorks.swarmShells,
        },
        why: systemWorks.swarmShells.map(
          sh =>
            `shell ${sh.shellIndex} at ${(sh.radiusM / astronomicalUnitM).toFixed(2)} AU: ${sh.builtCollectors}/${sh.capacityCollectors} collectors (${Math.round(sh.temperatureK)} K)`,
        ),
      };
    }

    case 'ground':
      return {
        ok: true,
        action: 'ground',
        data: {
          count: systemWorks.groundSlots.length,
          slots: systemWorks.groundSlots,
        },
        why: systemWorks.groundSlots.map(s => `${s.id} (${s.kind} on ${s.bodyId}): ${s.reason}`),
      };
  }
}
