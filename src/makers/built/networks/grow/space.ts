import { parsecM } from '../../../../core/physics/constants';
import { byName, childOf, draw } from '../../../../core/random/chain';
import type { WorldPeopleRecord } from '../../settlements/people/index';
import type { Metres, Moment, Ratio } from '../../settlements/units';
import { ruinAgedState, stampAgedElement } from '../age';
import { matchDesignBaseForWork } from '../bases';
import { solveCoupledNets } from '../flow/coupled';
import { NET_KIND_RECORDS, partSpecOf } from '../kinds';
import type {
  InfrastructureSlot,
  KeeperKind,
  Net,
  NetKindId,
  NetLink,
  NetNode,
  NetScale,
  Point3M,
  SolvedNet,
} from '../types';

// source: 1 parsec = 3.0856775814913673e16 m (IAU 2015 Resolution B2); 1 Julian light-year = 9.4607304725808e15 m.
export const PARSEC_M = parsecM;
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
