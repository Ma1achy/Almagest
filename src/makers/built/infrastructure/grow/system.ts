import type { WorldCauses, WorldPeopleRecord } from '../../settlements/people/index';
import { elapsedYearsBetween, type Metres, type Moment, type Years } from '../../settlements/units';
import type { EvaluatedStationWork, GroundSpaceSlot, SystemSpaceWorks } from '../../space-works';
import { matchDesignBaseForWork } from '../bases';
import type { PeopleNetChoice } from '../choice';
import { solveCoupledNets } from '../networks/coupled-flow';
import { NET_KIND_RECORDS, partSpecOf } from '../kinds';
import type { InfrastructureSlot, Net, NetKindId, NetLink, NetNode, Point3M, SolvedNet } from '../types';

export interface SystemSpace {
  readonly works: SystemSpaceWorks;
  readonly homeBodyId: string;
  readonly homeAtM: Point3M;
}

export interface SystemInfrastructure {
  readonly systemAddress: string;
  readonly nets: readonly Net[];
  readonly solvedByKind: Readonly<Partial<Record<NetKindId, SolvedNet>>>;
  readonly slots: readonly InfrastructureSlot[];
  readonly deadRelaysStillTurning: number;
  readonly liftStands: boolean;
  readonly why: string;
}

interface Place {
  readonly id: string;
  readonly at: Point3M;
  readonly builtYear: Years;
  readonly bestUntilYear: Years;
  readonly ruinedYear: Years | null;
  readonly share: number;
  readonly crewed: boolean;
  readonly why: string;
}

const distanceM = (a: Point3M, b: Point3M): Metres => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

export function buildSystemInfrastructure(
  systemAddress: string,
  causes: WorldCauses,
  record: WorldPeopleRecord,
  moment: Moment,
  choice: PeopleNetChoice,
  space: SystemSpace | null,
  cutIds?: ReadonlySet<string>,
): SystemInfrastructure {
  const empty = { systemAddress, nets: [], solvedByKind: {}, slots: [], deadRelaysStillTurning: 0, liftStands: false };
  if (!space) return { ...empty, why: 'not in yet: no space works were given for this system' };
  const { works, homeBodyId, homeAtM } = space;
  const yearsAt = (when: Moment): Years => elapsedYearsBetween(when, record.originMoment);
  const home = works.groundSlots.filter(slot => slot.bodyId === homeBodyId);

  const ofStation = ({ record: work, lifecycle, orbitState }: EvaluatedStationWork): Place | null => {
    if (lifecycle.stage === 'not-yet-begun' || lifecycle.stage === 'fallen') return null;
    const builtYear = yearsAt(work.foundedMoment);
    const lost = lifecycle.stage === 'derelict' || lifecycle.stage === 'depressurized' || lifecycle.stage === 'breaking-up';
    const [x, y, z] = orbitState.systemPositionM;
    return {
      id: work.id,
      at: [x - homeAtM[0], y - homeAtM[1], z - homeAtM[2]],
      builtYear,
      bestUntilYear: builtYear + work.designLifeYears,
      ruinedYear: lost ? builtYear + (work.abandonedAfterYears ?? lifecycle.ageYears) : null,
      share: lost ? 0 : lifecycle.builtShare * lifecycle.intactShare,
      crewed: work.crewCapacity > 0,
      why: `${work.name}: ${lifecycle.why}`,
    };
  };
  const ofSlot = (slot: GroundSpaceSlot): Place => {
    const builtYear = yearsAt(slot.foundedMoment);
    return {
      id: slot.id,
      at: [slot.dir[0] * causes.radiusM, slot.dir[1] * causes.radiusM, slot.dir[2] * causes.radiusM],
      builtYear,
      bestUntilYear: record.fall.years,
      ruinedYear: slot.activeAtMoment ? null : record.fall.years,
      share: slot.activeAtMoment ? 1 : 0,
      crewed: slot.activeAtMoment,
      why: slot.reason,
    };
  };
  const askedFor = new Map(works.briefs.map(brief => [brief.id, brief.want]));
  const stations = (wanted: (want: string | undefined, work: EvaluatedStationWork['record']) => boolean) =>
    works.stations.filter(s => wanted(askedFor.get(s.record.id), s.record)).flatMap(s => ofStation(s) ?? []);
  const slotsOf = (kind: GroundSpaceSlot['kind']) => home.filter(slot => slot.kind === kind).map(ofSlot);

  const slots: InfrastructureSlot[] = [];
  const nets: Net[] = [];

  const netOf = (kind: NetKindId) => {
    const id = `${systemAddress}/net/${kind}`;
    const nodes: NetNode[] = [];
    const links: NetLink[] = [];
    const node = (place: Place, role: NetNode['role'], subkind: string, capacity: number, demand: number): NetNode => {
      const part = partSpecOf(kind, subkind);
      const standing = place.ruinedYear === null;
      const designBaseId = matchDesignBaseForWork(part.capabilityTag, record.baseRecord, 1, true, causes.temperatureK, record.peopleSeed);
      const made: NetNode = {
        id: `${id}/${place.id}`,
        netKind: kind,
        scale: 'system',
        role,
        subkind,
        designBaseId,
        at: [place.at[0] / 1000, place.at[1] / 1000],
        spaceAtM: place.at,
        elevationM: Math.hypot(...place.at) - causes.radiusM,
        headM: 0,
        capacity: standing ? capacity : 0,
        demandBase: standing ? demand : 0,
        storeCapacity: role === 'store' ? capacity * 4 : 0,
        storeLevel: role === 'store' && standing ? capacity * 2 : 0,
        treatmentShare: 0,
        priority: 3,
        keeper: !standing ? 'abandoned' : place.crewed ? 'civic' : 'automated',
        builtYear: place.builtYear,
        bestYears: [place.builtYear, place.bestUntilYear],
        ruinedYear: place.ruinedYear,
        reusedYear: null,
        condition: place.share,
        state: standing ? 'working' : 'ruined',
        stillTurning: Math.hypot(...place.at) > causes.radiusM * 1.01,
        why: place.why,
      };
      nodes.push(made);
      if (role !== 'user') {
        slots.push({
          id: `${made.id}/slot`,
          address: made.id,
          scale: 'system',
          netKind: kind,
          workKind: subkind,
          designBaseId,
          at: made.at,
          spaceAtM: place.at,
          elevationM: made.elevationM,
          spanM: 120,
          capacity: made.capacity,
          powerW: kind === 'power' ? made.capacity * 1000 : 0,
          heatW: 0,
          builtYear: made.builtYear,
          state: made.state,
          active: standing,
          stillTurning: made.stillTurning,
          why: made.why,
        });
      }
      return made;
    };
    const link = (from: NetNode, to: NetNode, subkind: string) => {
      const part = partSpecOf(kind, subkind);
      const lost = from.state === 'ruined' ? from : to.state === 'ruined' ? to : null;
      links.push({
        id: `${from.id}>${to.id}`,
        netKind: kind,
        scale: 'system',
        subkind,
        fromNodeId: from.id,
        toNodeId: to.id,
        bidirectional: true,
        points: [from.at, to.at],
        elevationsM: [from.elevationM, to.elevationM],
        spaceEndsM: [from.spaceAtM!, to.spaceAtM!],
        lengthM: distanceM(from.spaceAtM!, to.spaceAtM!),
        widthM: 12,
        bearsNew: part.baseCapacity,
        bearsNow: lost ? 0 : part.baseCapacity,
        lossPerKm: part.lossPerKm,
        mendAtMoment: null,
        redundantCorridor: false,
        keeper: lost ? 'abandoned' : 'automated',
        builtYear: Math.max(from.builtYear, to.builtYear),
        bestYears: from.bestYears,
        ruinedYear: lost?.ruinedYear ?? null,
        reusedYear: null,
        condition: Math.min(from.condition, to.condition),
        state: lost ? 'ruined' : 'working',
        follows: 'orbit-line',
        why: `${subkind} from ${from.why.split(':')[0]}`,
      });
    };
    const keep = (why: string) => {
      if (nodes.length) nets.push({ id, kind, unit: NET_KIND_RECORDS[kind].unit, scale: 'system', scopeAddress: systemAddress, moment, ageYears: yearsAt(moment), nodes, links, reasons: [why] });
    };
    return { node, link, keep };
  };

  const messages = netOf('messages');
  const dishes = slotsOf('dish').map(p => messages.node(p, 'source', 'dish', partSpecOf('messages', 'dish').baseCapacity, 0));
  const relays = stations(want => want === 'relay').map(p => messages.node(p, 'change', 'relay', partSpecOf('messages', 'relay').baseCapacity, 0));
  const manned = stations((want, w) => want !== 'relay' && w.crewCapacity > 0);
  const crews = new Map(works.stations.map(s => [s.record.id, s.record.crewCapacity]));
  const callers = manned.map(p => messages.node(p, 'user', 'relay', 0, crews.get(p.id)! * choice.messagesPerHeadKbps));
  if (dishes.length) {
    for (const [i, relay] of relays.entries()) messages.link(dishes[i % dishes.length]!, relay, 'beam-link');
    for (const [i, caller] of callers.entries()) messages.link(relays.length ? relays[i % relays.length]! : dishes[i % dishes.length]!, caller, 'beam-link');
  }
  messages.keep('dishes on the ground reach their stations, by way of the relays where one stands');

  const power = netOf('power');
  const swarmW = works.swarmShells.reduce((sum, shell) => sum + shell.activePowerW, 0);
  const swarms = works.greatWorks.filter(g => g.record.kind === 'stellar-swarm' && swarmW > 0).map(g =>
    power.node({
      id: g.record.id,
      at: [g.record.radiusM, 0, 0],
      builtYear: yearsAt(g.record.foundedMoment),
      bestUntilYear: record.fall.years,
      ruinedYear: g.state.status === 'drifting-ruin' ? record.fall.years : null,
      share: g.state.intactShare,
      crewed: false,
      why: `${g.record.name}: ${g.state.why}`,
    }, 'source', 'solar-collector', swarmW / 1000, 0));
  const collectors = [...swarms, ...stations(want => want === 'gather-light').map(p => {
    const made = works.stations.find(s => s.record.id === p.id)!;
    return power.node(p, 'source', 'solar-collector', made.activePowerW / 1000, 0);
  })];
  if (collectors.length) {
    for (const [i, p] of stations((want, w) => want !== 'gather-light' && w.powerConsumedW > w.powerGeneratedW).entries()) {
      const made = works.stations.find(s => s.record.id === p.id)!.record;
      power.link(collectors[i % collectors.length]!, power.node(p, 'user', 'solar-collector', 0, (made.powerConsumedW - made.powerGeneratedW) / 1000), 'power-beam');
    }
  }
  power.keep('beams from their collectors feed the works that do not make their own power');

  const ways = netOf('ways');
  const pads = slotsOf('pad').map(p => ways.node(p, 'source', 'launch-pad', partSpecOf('ways', 'launch-pad').baseCapacity, 0));
  if (pads.length) {
    for (const [i, p] of stations((_, w) => w.crewCapacity > 0).entries()) {
      ways.link(pads[i % pads.length]!, ways.node(p, 'user', 'orbital-yard', 0, crews.get(p.id)!), 'orbit-lane');
    }
  }
  const lift = works.greatWorks.find(g => g.record.kind === 'orbital-lift' && g.state.status === 'standing');
  const foot = home.find(slot => slot.kind === 'lift-foot' && slot.linkedWorkId === lift?.record.id);
  if (lift && foot) {
    const ground = ofSlot(foot);
    const reach = lift.record.topRadiusM / causes.radiusM;
    ways.link(
      ways.node(ground, 'source', 'lift-foot', partSpecOf('ways', 'lift-foot').baseCapacity, 0),
      ways.node({ ...ground, id: lift.record.id, at: [ground.at[0] * reach, ground.at[1] * reach, ground.at[2] * reach], why: lift.record.why }, 'junction', 'orbital-yard', 0, 0),
      'space-lift',
    );
  }
  ways.keep('rockets from their pads, and a lift where one stands');

  const fuel = netOf('fuel');
  const mines = slotsOf('mine').map(p => fuel.node(p, 'source', 'coal-oil-works', partSpecOf('fuel', 'coal-oil-works').baseCapacity, 0));
  if (mines.length) {
    for (const [i, p] of stations(want => want === 'carry').entries()) {
      fuel.link(mines[i % mines.length]!, fuel.node(p, 'store', 'fuel-depot', partSpecOf('fuel', 'fuel-depot').baseCapacity, 0), 'fuel-pipe');
    }
  }
  fuel.keep('what is dug goes up to the depots');

  return {
    systemAddress,
    nets,
    solvedByKind: solveCoupledNets(nets, { gravityMs2: causes.gravityMs2, centreDir: [1, 0, 0], people: record.baseRecord, cutIds }),
    slots,
    deadRelaysStillTurning: relays.filter(r => r.state === 'ruined').length,
    liftStands: Boolean(lift),
    why: nets.length ? 'nets between the works that stand in this system' : 'nothing of theirs stands in space yet',
  };
}
