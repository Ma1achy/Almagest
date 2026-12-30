import { clamp } from '../../../../core/math/vec';
import { byName, childOf } from '../../../../core/random/chain';
import type { CivilisationSnapshot, WorldCauses, WorldPeopleRecord } from '../../settlements/people/index';
import type { Metres, UnitDir3 } from '../../settlements/units';
import { stampAgedElement } from '../age';
import { matchDesignBaseForWork } from '../bases';
import { solveCoupledNets } from '../flow/coupled';
import { NET_KIND_RECORDS, partSpecOf } from '../kinds';
import { netStagesOf } from '../stages';
import type {
  KeeperKind,
  Net,
  NetKindId,
  NetLink,
  NetNode,
  Point3M,
  SolvedNet,
} from '../types';
import type { RegionInfrastructure } from './region';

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
  const techRatio = clamp((snapshot.craft.iron + snapshot.craft.steel + snapshot.craft.beyond) / 3, 0, 1);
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
      const baseDesign = matchDesignBaseForWork(
        part.capabilityTag,
        peopleRecord.baseRecord,
        techRatio,
        false,
        causes.temperatureK,
        seed,
      );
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
