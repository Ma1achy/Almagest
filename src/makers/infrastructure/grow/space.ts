import { byName, childOf, draw } from '../../../core/chain';
import type { CivilisationSnapshot, WorldCauses, WorldPeopleRecord } from '../../settlements/people/index';
import { clampUnit, type Metres, type Moment, type Ratio, type UnitDir3 } from '../../settlements/units';
import type { Point3M } from '../types';
import { ruinAgedState, stampAgedElement } from '../age';
import { matchDesignBaseForWork } from '../bases';
import { netStagesOf } from '../stages';
import { solveCoupledNets } from '../flow';
import type { RegionInfrastructure } from './region';
import { NET_KIND_RECORDS, partSpecOf } from '../kinds';
import type {
  InfrastructureSlot,
  KeeperKind,
  Net,
  NetKindId,
  NetLink,
  NetNode,
  NetScale,
  SolvedNet,
} from '../types';

// source: 1 parsec = 3.0856775814913673e16 m (IAU 2015 Resolution B2); 1 Julian light-year = 9.4607304725808e15 m.
export const PARSEC_M = 3.0856775814913673e16;
export const LIGHT_YEAR_M = 9.4607304725808e15;

export interface StarHoldingNode {
  readonly starAddress: string;
  readonly positionPc: readonly [number, number, number];
  readonly luminosityW: number;
  readonly populationCount: number;
  readonly hasSwarm: boolean;
  readonly swarmShare: Ratio;
  readonly settledYear: number;
  readonly alive: boolean;
}

export interface StarSectorFace {
  readonly sectorAddress: string;
  readonly stars: readonly StarHoldingNode[];
}

export function unifiedScaleForKardashev(kardashev: number, hasStarHoldings: boolean): NetScale {
  if (kardashev >= 2.55 && hasStarHoldings) return 'stars';
  if (kardashev >= 1.85) return 'system';
  if (kardashev >= 0.85) return 'world';
  if (kardashev >= 0.52) return 'region';
  return 'town';
}

function dist3M(a: Point3M, b: Point3M): Metres {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function sphereChordM(a: UnitDir3, b: UnitDir3, radiusM: Metres): Metres {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  return Math.max(1000, Math.acos(dot) * radiusM);
}

export function buildWorldScaleNets(
  bodyAddress: string,
  regions: readonly RegionInfrastructure[],
  causes: WorldCauses,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  cutIds?: ReadonlySet<string>,
): {
  readonly nets: readonly Net[];
  readonly solvedByKind: Readonly<Partial<Record<NetKindId, SolvedNet>>>;
} {
  const ageYears = Math.max(0, snapshot.elapsedYears);
  const stages = netStagesOf(peopleRecord, snapshot.elapsedYears);
  const hasGlobalGrid = stages.has('electric');
  const hasNavigation = stages.has('sails');
  const worldKinds: readonly NetKindId[] = ['power', 'messages', 'ways', 'fuel', 'keeping'];
  const techRatio = clampUnit((snapshot.craft.iron + snapshot.craft.steel + snapshot.craft.beyond) / 3);
  const keeper: KeeperKind = !snapshot.alive ? 'abandoned' : snapshot.craft.beyond >= 0.8 ? 'automated' : 'crown';

  const nets: Net[] = [];
  let seq = 0;

  for (const kind of worldKinds) {
    if (!regions.some(r => r.choice.activeKinds.includes(kind))) continue;
    const netId = `${bodyAddress}/world-net/${kind}`;
    const nodes: NetNode[] = [];
    const links: NetLink[] = [];
    const reasons: string[] = [];

    for (let i = 0; i < regions.length; i++) {
      const reg = regions[i]!;
      const regDemand = reg.totalDemandByKind[kind] ?? 0;
      const regCap = reg.nets
        .find(n => n.kind === kind)
        ?.nodes.filter(n => n.role === 'source' || n.role === 'change')
        .reduce((s, n) => s + n.capacity, 0) ?? 0;
      seq++;
      const seed = childOf(peopleRecord.peopleSeed, 'part', seq);
      const sub = NET_KIND_RECORDS[kind].parts[0]!.subkind;
      const part = partSpecOf(kind, sub);
      const { life, aged } = stampAgedElement({
        itemSeed: seed,
        builtYear: 0,
        queryYear: ageYears,
        moment: snapshot.moment,
        part,
        keeper,
        civilisationAlive: snapshot.alive,
        collapseYears: peopleRecord.fall.years,
      });
      const pt: readonly [number, number] = [
        Math.atan2(reg.centreDir[1], reg.centreDir[0]) * causes.radiusM,
        Math.asin(Math.max(-1, Math.min(1, reg.centreDir[2]))) * causes.radiusM,
      ];
      const spacePt: Point3M = [
        reg.centreDir[0] * causes.radiusM,
        reg.centreDir[1] * causes.radiusM,
        reg.centreDir[2] * causes.radiusM,
      ];

      const supId = `${netId}/region-supply/${i}`;
      const usrId = `${netId}/region-demand/${i}`;
      const baseDesign = matchDesignBaseForWork(part.capabilityTag, peopleRecord.baseRecord, techRatio, false, causes.temperatureK, seed);
      const makeWorldPoolNode = (
        id: string,
        role: NetNode['role'],
        capacity: number,
        demandBase: number,
        why: string,
      ): NetNode => ({
        ...aged,
        id,
        netKind: kind,
        scale: 'world',
        role,
        subkind: sub,
        designBaseId: baseDesign,
        at: pt,
        spaceAtM: spacePt,
        elevationM: 10,
        headM: 0,
        capacity,
        demandBase,
        storeCapacity: 0,
        storeLevel: 0,
        treatmentShare: 0,
        priority: 2,
        stillTurning: false,
        childScopeAddress: reg.regionAddress,
        why,
      });

      nodes.push(
        makeWorldPoolNode(supId, 'source', regCap * life.capacityFactor, 0, `regional ${kind} generation pool of ${reg.regionAddress}`),
        makeWorldPoolNode(usrId, 'user', 0, snapshot.alive ? regDemand : 0, `aggregated ${kind} demand of ${reg.regionAddress}`),
      );

      const localBears = Math.max(100, regCap * 2);
      links.push({
        ...aged,
        id: `${netId}/local-bus/${i}`,
        netKind: kind,
        scale: 'world',
        subkind: NET_KIND_RECORDS[kind].parts.find(p => p.role === 'link')?.subkind ?? sub,
        fromNodeId: supId,
        toNodeId: usrId,
        bidirectional: true,
        points: [pt, [pt[0] + 100, pt[1] + 100]],
        elevationsM: [10, 10],
        spaceEndsM: [spacePt, spacePt],
        lengthM: 100,
        widthM: 4,
        bearsNew: localBears,
        bearsNow: localBears * life.capacityFactor,
        lossPerKm: 0,
        mendAtMoment: null,
        redundantCorridor: true,
        follows: 'older-line',
        why: `intra-regional ${kind} trunk bus`,
      });
    }

    const canInterconnect =
      hasGlobalGrid || (kind === 'ways' && hasNavigation) || (kind === 'messages' && hasNavigation);

    if (canInterconnect && regions.length >= 2) {
      const linkSub =
        kind === 'messages'
          ? hasGlobalGrid ? 'undersea-cable' : 'runner-way'
          : kind === 'ways'
            ? 'ship-lane'
            : kind === 'power'
              ? 'wire'
              : kind === 'fuel'
                ? 'fuel-pipe'
                : 'ward-reach';
      const part = partSpecOf(kind, linkSub);
      const builtYear = stages.since('electric') ?? stages.since('sails') ?? 0;

      for (let i = 0; i < regions.length; i++) {
        const j = (i + 1) % regions.length;
        if (i === 1 && regions.length === 2) break;
        const regA = regions[i]!;
        const regB = regions[j]!;
        const supA = `${netId}/region-supply/${i}`;
        const supB = `${netId}/region-supply/${j}`;
        const nodeA = nodes.find(n => n.id === supA)!;
        const nodeB = nodes.find(n => n.id === supB)!;
        const distM = sphereChordM(regA.centreDir, regB.centreDir, causes.radiusM);
        seq++;
        const { life, aged } = stampAgedElement({
          itemSeed: byName(peopleRecord.peopleSeed, 'part', `${netId}/inter-region/${i}-${j}`),
          builtYear,
          queryYear: ageYears,
          moment: snapshot.moment,
          part,
          keeper,
          civilisationAlive: snapshot.alive,
          collapseYears: peopleRecord.fall.years,
        });
        const interBears = Math.max(1000, nodes.reduce((s, n) => s + n.capacity, 0));
        links.push({
          ...aged,
          id: `${netId}/inter-region/${i}-${j}`,
          netKind: kind,
          scale: 'world',
          subkind: linkSub,
          fromNodeId: supA,
          toNodeId: supB,
          bidirectional: true,
          points: [nodeA.at, nodeB.at],
          elevationsM: [0, 0],
          spaceEndsM: [nodeA.spaceAtM!, nodeB.spaceAtM!],
          lengthM: distM,
          widthM: 6,
          bearsNew: interBears,
          bearsNow: interBears * life.capacityFactor,
          lossPerKm: part.lossPerKm * 0.1,
          mendAtMoment: life.mendAtMoment,
          redundantCorridor: regions.length >= 3,
          follows: linkSub === 'undersea-cable' || linkSub === 'ship-lane' ? 'sea-bed' : 'least-cost-way',
          why: `planetary ${linkSub} uniting regions into one world grid`,
        });
      }
      reasons.push(`world-scale ${kind} ring unites ${regions.length} regions as one planetary net`);
    }

    nets.push({
      id: netId,
      kind,
      unit: NET_KIND_RECORDS[kind].unit,
      scale: 'world',
      scopeAddress: bodyAddress,
      moment: snapshot.moment,
      ageYears,
      nodes,
      links,
      reasons,
    });
  }

  const solvedByKind = solveCoupledNets(nets, {
    gravityMs2: causes.gravityMs2,
    centreDir: regions[0]?.centreDir ?? [1, 0, 0],
    people: peopleRecord.baseRecord,
    cutIds,
  });

  return { nets, solvedByKind };
}

export interface StarSectorInfrastructure {
  readonly sectorAddress: string;
  readonly nets: readonly Net[];
  readonly solvedByKind: Readonly<Partial<Record<NetKindId, SolvedNet>>>;
  readonly slots: readonly InfrastructureSlot[];
}

export function buildStarSectorInfrastructure(
  sector: StarSectorFace,
  peopleRecord: WorldPeopleRecord,
  moment: Moment,
  elapsedYears: number,
  cutIds?: ReadonlySet<string>,
): StarSectorInfrastructure {
  if (sector.stars.length < 2) {
    return { sectorAddress: sector.sectorAddress, nets: [], solvedByKind: {}, slots: [] };
  }

  const nets: Net[] = [];
  const slots: InfrastructureSlot[] = [];
  const seed = childOf(peopleRecord.peopleSeed, 'place', 7);
  const kinds: readonly NetKindId[] = ['power', 'messages', 'ways', 'fuel'];

  for (const kind of kinds) {
    const netId = `${sector.sectorAddress}/star-net/${kind}`;
    const nodes: NetNode[] = [];
    const links: NetLink[] = [];

    for (let i = 0; i < sector.stars.length; i++) {
      const star = sector.stars[i]!;
      const posM: Point3M = [
        star.positionPc[0] * PARSEC_M,
        star.positionPc[1] * PARSEC_M,
        star.positionPc[2] * PARSEC_M,
      ];
      const keeper: KeeperKind = star.alive ? 'automated' : 'abandoned';
      const sub =
        kind === 'power'
          ? 'solar-collector'
          : kind === 'messages'
            ? 'relay'
            : kind === 'ways'
              ? 'orbital-yard'
              : 'fuel-depot';
      const part = partSpecOf(kind, sub);
      const itemSeed = byName(seed, 'part', `${netId}/star/${i}`);
      const { life, aged: rawStarAged } = stampAgedElement({
        itemSeed,
        builtYear: star.settledYear,
        queryYear: elapsedYears,
        moment,
        part,
        keeper,
        civilisationAlive: star.alive,
        collapseYears: star.alive ? null : elapsedYears - 80,
        inSpace: true,
      });
      const starAged = star.alive ? rawStarAged : ruinAgedState(rawStarAged, elapsedYears - 40, 0.1);
      const designBaseId = matchDesignBaseForWork(part.capabilityTag, peopleRecord.baseRecord, 0.95, true, 280, itemSeed);

      const isPowerSender = kind === 'power' && star.hasSwarm && star.swarmShare > 0;
      const role: NetNode['role'] =
        kind === 'power'
          ? isPowerSender
            ? 'source'
            : 'user'
          : i === 0
            ? 'source'
            : 'user';

      const cap =
        kind === 'power'
          ? isPowerSender
            ? (star.luminosityW * star.swarmShare) / 1000 * 0.05
            : 0
          : role === 'source'
            ? 1e9
            : 0;
      const demand =
        role === 'user'
          ? kind === 'power'
            ? Math.max(1e6, star.populationCount * 50)
            : kind === 'messages'
              ? Math.max(5e4, star.populationCount * 0.5)
              : Math.max(500, star.populationCount * 1e-4)
          : 0;

      const nodeId = `${netId}/star/${i}`;
      nodes.push({
        ...starAged,
        id: nodeId,
        netKind: kind,
        scale: 'stars',
        role,
        subkind: sub,
        designBaseId,
        at: [star.positionPc[0] * 1e3, star.positionPc[1] * 1e3],
        spaceAtM: posM,
        elevationM: 0,
        headM: 0,
        capacity: star.alive ? cap * life.capacityFactor : 0,
        demandBase: star.alive ? demand : 0,
        storeCapacity: kind === 'fuel' ? 5e8 : 0,
        storeLevel: kind === 'fuel' && star.alive ? 3e8 : 0,
        treatmentShare: 0,
        priority: 2,
        stillTurning: true,
        childScopeAddress: star.starAddress,
        why:
          kind === 'power' && isPowerSender
            ? `Dyson swarm at ${star.starAddress} sending gathered starlight onward by collimated beam`
            : `interstellar ${sub} and navigation beacon at ${star.starAddress}`,
      });

      slots.push({
        id: `${nodeId}/slot`,
        address: nodeId,
        scale: 'stars',
        netKind: kind,
        workKind: sub,
        designBaseId,
        at: [star.positionPc[0] * 1e3, star.positionPc[1] * 1e3],
        spaceAtM: posM,
        elevationM: 0,
        spanM: 1200,
        capacity: cap,
        powerW: kind === 'power' ? cap * 1000 : 0,
        heatW: 0,
        builtYear: star.settledYear,
        state: star.alive ? life.state : 'ruined',
        active: star.alive,
        stillTurning: true,
        why: `interstellar ${sub} at ${star.starAddress}`,
      });
    }

    for (let i = 1; i < nodes.length; i++) {
      const nearestPrev = nodes
        .slice(0, i)
        .reduce((best, cand) =>
          dist3M(nodes[i]!.spaceAtM!, cand.spaceAtM!) < dist3M(nodes[i]!.spaceAtM!, best.spaceAtM!) ? cand : best,
        );
      const cur = nodes[i]!;
      const distanceM = dist3M(nearestPrev.spaceAtM!, cur.spaceAtM!);
      const lightYears = distanceM / LIGHT_YEAR_M;
      const linkSub =
        kind === 'power'
          ? 'power-beam'
          : kind === 'messages'
            ? 'beam-link'
            : kind === 'ways'
              ? 'orbit-lane'
              : 'fuel-pipe';
      const builtYear = Math.max(nearestPrev.builtYear, cur.builtYear) + Math.ceil(lightYears * 2);
      const alive = nearestPrev.state !== 'ruined' && cur.state !== 'ruined';
      const relayHops = Math.max(1, Math.round(lightYears / 1.5));

      links.push({
        id: `${netId}/star-lane-${i}`,
        netKind: kind,
        scale: 'stars',
        subkind: linkSub,
        fromNodeId: nearestPrev.id,
        toNodeId: cur.id,
        bidirectional: true,
        points: [nearestPrev.at, cur.at],
        elevationsM: [0, 0],
        spaceEndsM: [nearestPrev.spaceAtM!, cur.spaceAtM!],
        lengthM: distanceM,
        widthM: 50,
        bearsNew: 1e12,
        bearsNow: alive ? 1e12 : 0,
        // source: parsec-scale optical/laser relay chain attenuation (~ 1.5% per light-year across intermediate lens relays).
        lossPerKm: (0.015 / (LIGHT_YEAR_M / 1000)),
        keeper: alive ? 'automated' : 'abandoned',
        builtYear,
        bestYears: [builtYear, builtYear + 800],
        ruinedYear: alive ? null : elapsedYears - 20,
        reusedYear: null,
        condition: alive ? 0.94 : 0.06,
        state: alive ? 'working' : 'ruined',
        mendAtMoment: null,
        redundantCorridor: draw(seed, 'star.lane.red', i) > 0.5,
        follows: 'star-line',
        why:
          kind === 'messages'
            ? `chain of ${relayHops} deep-space relays ${lightYears.toFixed(2)} light-years apart`
            : kind === 'power'
              ? `collimated gathered starlight sent across ${lightYears.toFixed(2)} light-years`
              : `interstellar yard and beacon corridor (${lightYears.toFixed(2)} ly)`,
      });
    }

    nets.push({
      id: netId,
      kind,
      unit: NET_KIND_RECORDS[kind].unit,
      scale: 'stars',
      scopeAddress: sector.sectorAddress,
      moment,
      ageYears: elapsedYears,
      nodes,
      links,
      reasons: ['relays years apart, yards, beacons and gathered starlight sent between stars'],
    });
  }

  const solvedByKind = solveCoupledNets(nets, {
    gravityMs2: 9.81,
    centreDir: [1, 0, 0],
    people: peopleRecord.baseRecord,
    cutIds,
  });

  return {
    sectorAddress: sector.sectorAddress,
    nets,
    solvedByKind,
    slots,
  };
}
