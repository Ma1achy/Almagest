import type { LocalPoint2 } from '../../../settlements/units';
import type { NetKindId, NetLink, NetNode } from '../../types';
import type { TownBuildContext } from './context';

export function buildTownCivicHub(
  ctx: TownBuildContext,
  kind: Exclude<NetKindId, 'water' | 'waste' | 'power' | 'fuel' | 'heat'>,
  netId: string,
  nodes: NetNode[],
  links: NetLink[],
): string {
  const {
    town,
    site,
    choice,
    ageYears,
    masonryYear,
    electricYear,
    industryYear,
    springPt,
    springZ,
    elevAt,
    makeNode,
    makeLink,
  } = ctx;

  if (kind === 'air') {
    const airId = `${netId}/source/air-pump-0`;
    const bellId = `${netId}/store/air-bell-40`;
    nodes.push(
      makeNode({
        id: airId,
        netKind: 'air',
        role: 'source',
        subkind: 'air-pump',
        at: springPt,
        elevationM: springZ,
        capacity: Math.max(650, site.populationCount * choice.airPerHeadLps * 2.5),
        builtYear: 0,
        why:
          choice.medium === 'water'
            ? 'stream-shaken gill pump driving fresh oxygenated current'
            : 'intake compressor supplying breathable dome air',
      }),
    );
    if (ageYears >= 40) {
      nodes.push(
        makeNode({
          id: bellId,
          netKind: 'air',
          role: 'store',
          subkind: 'air-bell',
          at: town.centre,
          elevationM: town.baseElevationM,
          capacity: Math.max(400, site.populationCount * choice.airPerHeadLps),
          storeCapacity: Math.max(1800, site.populationCount * choice.airPerHeadLps * 4),
          builtYear: 40,
          why: 'pressurised air bell reserve against pump lull',
        }),
      );
      links.push(
        makeLink({
          id: `${netId}/link/air-trunk-40`,
          netKind: 'air',
          subkind: 'air-pipe',
          fromNodeId: airId,
          toNodeId: bellId,
          bidirectional: true,
          points: [springPt, town.centre],
          elevationsM: [springZ, town.baseElevationM],
          widthM: 0.9,
          bearsScale: 2.2,
          builtYear: 40,
          redundantCorridor: true,
          follows: 'river',
          why: 'doubled breath trunk into central air bell',
        }),
      );
      return bellId;
    }
    return airId;
  }

  if (kind === 'sound') {
    const callerId = `${netId}/source/knocker-0`;
    nodes.push(
      makeNode({
        id: callerId,
        netKind: 'sound',
        role: 'source',
        subkind: 'knocker-bell',
        at: town.centre,
        elevationM: town.baseElevationM,
        capacity: Math.max(180, town.plots.length * 4),
        builtYear: 0,
        why: 'central stone knocker and five-pad acoustic exchange',
      }),
    );
    return callerId;
  }

  if (kind === 'light') {
    const mastId = `${netId}/source/mirror-mast`;
    nodes.push(
      makeNode({
        id: mastId,
        netKind: 'light',
        role: 'source',
        subkind: 'mirror-mast',
        at: town.centre,
        elevationM: town.baseElevationM + 12,
        capacity: Math.max(850, town.plots.length * 14),
        builtYear: masonryYear ?? Math.min(ageYears, 80),
        why: 'roof heliostat mast gathering sun into silvered street light-pipes',
      }),
    );
    return mastId;
  }

  if (kind === 'messages') {
    const postId = `${netId}/source/post-0`;
    nodes.push(
      makeNode({
        id: postId,
        netKind: 'messages',
        role: 'source',
        subkind: 'post-house',
        at: town.centre,
        elevationM: town.baseElevationM,
        capacity: electricYear !== null ? 48000 : 12,
        builtYear: 0,
        why: 'market post house and courier dispatch hall',
      }),
    );
    if (electricYear !== null) {
      const mastId = `${netId}/source/radio-mast`;
      const mastPt: LocalPoint2 = [springPt[0] + 20, springPt[1] + 20];
      nodes.push(
        makeNode({
          id: mastId,
          netKind: 'messages',
          role: 'source',
          subkind: 'radio-mast',
          at: mastPt,
          elevationM: springZ + 6,
          capacity: Math.max(48000, site.populationCount * choice.messagesPerHeadKbps * 2.5),
          builtYear: electricYear,
          why: 'high-ground telegraph and radio mast overlooking town',
        }),
      );
      links.push(
        makeLink({
          id: `${netId}/link/mast-tie`,
          netKind: 'messages',
          subkind: 'signal-wire',
          fromNodeId: mastId,
          toNodeId: postId,
          bidirectional: true,
          points: [mastPt, town.centre],
          elevationsM: [springZ + 6, town.baseElevationM],
          widthM: 0.4,
          bearsScale: 2.5,
          builtYear: electricYear,
          redundantCorridor: true,
          follows: 'ridge',
          why: 'trunk signal cable from high radio mast to central post exchange',
        }),
      );
      return mastId;
    }
    return postId;
  }

  if (kind === 'ways') {
    const gateId = `${netId}/source/way-gate-0`;
    nodes.push(
      makeNode({
        id: gateId,
        netKind: 'ways',
        role: 'source',
        subkind: 'way-gate',
        at: town.centre,
        elevationM: town.baseElevationM,
        capacity: Math.max(1200, site.populationCount * 0.45),
        builtYear: 0,
        why: 'market square freight hub and crossroads',
      }),
    );
    for (const work of town.works) {
      if (work.kind === 'quay' || (work.kind === 'station' && industryYear !== null)) {
        const wId = `${netId}/change/${work.kind}-${work.builtYear}`;
        const sub = work.kind === 'quay' ? 'harbour' : 'station';
        nodes.push(
          makeNode({
            id: wId,
            netKind: 'ways',
            role: 'change',
            subkind: sub,
            at: work.at,
            elevationM: work.elevationM,
            capacity: sub === 'harbour' ? 5600 : 4200,
            builtYear: work.builtYear,
            why: work.why,
          }),
        );
        links.push(
          makeLink({
            id: `${netId}/link/${work.kind}-spur`,
            netKind: 'ways',
            subkind: work.kind === 'station' ? 'rail' : 'road',
            fromNodeId: wId,
            toNodeId: gateId,
            bidirectional: true,
            points: [work.at, town.centre],
            elevationsM: [work.elevationM, town.baseElevationM],
            widthM: 8.5,
            bearsScale: 2.5,
            builtYear: work.builtYear,
            follows: 'street',
            why: `mode-change link from ${work.kind} into market crossroads`,
          }),
        );
      }
    }
    return gateId;
  }

  if (kind === 'walls') {
    const sub = choice.needsHabitatDome
      ? 'dome'
      : choice.needsFloodDykes && site.isHarbour
        ? 'dyke'
        : 'wall-bastion';
    const wallId = `${netId}/source/shelter-0`;
    const builtYr = town.wall?.builtYear ?? Math.min(ageYears, 80);
    const wallRuinedEarly =
      town.wall && !town.wall.intactAtQuery && !choice.needsHabitatDome && !choice.needsFloodDykes;
    nodes.push(
      makeNode({
        id: wallId,
        netKind: 'walls',
        role: 'source',
        subkind: sub === 'dyke' ? 'wall-bastion' : sub,
        at: town.centre,
        elevationM: town.baseElevationM,
        capacity: Math.max(30000, site.populationCount * 2.5),
        builtYear: builtYr,
        keeper: wallRuinedEarly ? 'abandoned' : undefined,
        why: choice.needsHabitatDome
          ? 'pressurised town canopy holding breathable air'
          : choice.needsFloodDykes && site.isHarbour
            ? 'coastal surge dyke and sluice gates protecting low streets'
            : 'curtain wall and gatehouses sheltering town quarters',
      }),
    );
    return wallId;
  }

  const storeId = `${netId}/store/granary-0`;
  const watchId = `${netId}/source/watch-0`;
  nodes.push(
    makeNode({
      id: watchId,
      netKind: 'keeping',
      role: 'source',
      subkind: 'watch-rescue',
      at: town.centre,
      elevationM: town.baseElevationM,
      capacity: Math.max(25000, site.populationCount * 1.8),
      builtYear: 0,
      why: 'town watch, fire bucket brigade and rescue hall',
    }),
    makeNode({
      id: storeId,
      netKind: 'keeping',
      role: 'store',
      subkind: 'granary-store',
      at: [town.centre[0] + 18, town.centre[1] + 12],
      elevationM: town.baseElevationM,
      capacity: Math.max(15000, site.populationCount * 1.2),
      storeCapacity: Math.max(45000, site.populationCount * 3),
      builtYear: 0,
      why: 'market granary and winter food reserve',
    }),
  );
  links.push(
    makeLink({
      id: `${netId}/link/store-watch-0`,
      netKind: 'keeping',
      subkind: 'ward-reach',
      fromNodeId: watchId,
      toNodeId: storeId,
      bidirectional: true,
      points: [town.centre, [town.centre[0] + 18, town.centre[1] + 12]],
      elevationsM: [town.baseElevationM, town.baseElevationM],
      widthM: 3.0,
      builtYear: 0,
      follows: 'street',
      why: 'civic ward link between watch post and granary',
    }),
  );
  if (masonryYear !== null) {
    const archiveId = `${netId}/store/archive-80`;
    const clinicId = `${netId}/source/clinic-80`;
    const schoolId = `${netId}/source/school-80`;
    const clinicPt: LocalPoint2 = [town.centre[0] - 24, town.centre[1] + 18];
    nodes.push(
      makeNode({
        id: archiveId,
        netKind: 'keeping',
        role: 'store',
        subkind: 'archive',
        at: [town.centre[0] - 18, town.centre[1] - 16],
        elevationM: town.baseElevationM,
        capacity: Math.max(20000, site.populationCount),
        storeCapacity: Math.max(50000, site.populationCount * 2),
        builtYear: masonryYear,
        why: 'civic archive and memory hall keeping charters and charts',
      }),
      makeNode({
        id: clinicId,
        netKind: 'keeping',
        role: 'source',
        subkind: 'clinic',
        at: clinicPt,
        elevationM: elevAt(clinicPt),
        capacity: Math.max(22000, site.populationCount * 1.4),
        builtYear: masonryYear,
        why: 'physic hall and clinic tending sickness and injury',
      }),
      makeNode({
        id: schoolId,
        netKind: 'keeping',
        role: 'source',
        subkind: 'school',
        at: [town.centre[0] + 26, town.centre[1] - 16],
        elevationM: town.baseElevationM,
        capacity: Math.max(18000, site.populationCount * 1.1),
        builtYear: masonryYear,
        why: 'apprentice and parish school',
      }),
    );
    for (const [subNodeId, pt] of [
      [archiveId, [town.centre[0] - 18, town.centre[1] - 16] as LocalPoint2],
      [clinicId, clinicPt],
      [schoolId, [town.centre[0] + 26, town.centre[1] - 16] as LocalPoint2],
    ] as const) {
      links.push(
        makeLink({
          id: `${subNodeId}-tie`,
          netKind: 'keeping',
          subkind: 'ward-reach',
          fromNodeId: subNodeId,
          toNodeId: watchId,
          bidirectional: true,
          points: [pt, town.centre],
          elevationsM: [elevAt(pt), town.baseElevationM],
          widthM: 3.5,
          builtYear: masonryYear,
          redundantCorridor: subNodeId === clinicId,
          follows: 'street',
          why: 'doubled civic reach connecting care hall into town heart',
        }),
      );
    }
  }
  return watchId;
}
