import { byName } from '../../../../core/random/chain';
import { failed, succeeded } from '../../../../core/result';
import type { Stuff } from '../../../../core/physics/matter/substances/tables/numbers';
import type { Answer } from '../../../../universe/address/faces';
import { YEAR_STEPS, type Moment } from '../../../../universe/time/clock';
import type { TownPlot } from '../../settlements/town';
import { frontage, programmes } from './frontage';
import { fate } from '../architecture/buildings/house/age';
import { heightOf } from '../architecture/buildings/house/index';
import { MATTER } from '../architecture/buildings/matter';
import { BUILDING } from '../architecture/buildings/practice';
import type { Kind } from '../architecture/buildings/kinds';
import { kindOf, ways } from '../architecture/way';
import { backyard } from './backyard';
import { fitEntrance } from './entrance';
import { footprintOf, rangesOf, standsOn } from './footprint';
import type { Foundation } from './foundation';
import type { Building, BuildingSite, BuildingStage } from './gives';
import { houseMesh } from './mesh';
import { fallenStones } from './rubble';
import { fitRooms, type RoomBody } from './rooms';

export interface HouseAsked {
  readonly plot: TownPlot;
  readonly seed: number;
  readonly body: RoomBody;
  readonly gravityMS2: number;
  readonly wet: number;
  readonly built: Moment;
  readonly abandoned?: Moment;
  readonly moment: Moment;
  readonly ground?: Foundation;
  readonly site?: BuildingSite;
  readonly stage?: BuildingStage;
  readonly maintained?: Moment;
}

const WALL_STUFF: Readonly<Record<string, string>> = {
  oak: 'oak timber', greybrick: 'fired clay', hollowbrick: 'fired clay', yellowbrick: 'fired clay',
  ashlar: 'limestone', basalt: 'basalt', boards: 'weathered wood', brick: 'fired clay',
  'brick-soot': 'fired clay', concrete: 'concrete', fieldstone: 'granite', flatbrick: 'fired clay',
  frame: 'oak timber', granite: 'granite', logs: 'weathered wood', marble: 'marble',
  mudbrick: 'mudbrick', planks: 'weathered wood', rubble: 'limestone', sandstone: 'sandstone', steel: 'steel',
};

export function makeHouse(asked: HouseAsked, substances: { stuff(asked: { id: string }): Answer<Stuff> }): Answer<{ building: Building; kind: Kind; decay: ReturnType<typeof fate> }> {
  const { plot, body, built, abandoned, moment, wet, maintained = built, stage = abandoned !== undefined && moment >= abandoned ? 'ruin' : 'use' } = asked;
  if (moment < built) return failed({ kind: 'nothing-there', address: plot.building.id, what: 'the house before it was built' });
  const programme = programmes[plot.use];
  if (!programme) return failed({ kind: 'nothing-there', address: plot.building.id, what: 'a building on open ground' });
  const base = ways()[plot.building.architectureWayId];
  if (!base) return failed({ kind: 'part-not-in-yet', what: 'the architecture for this plot' });

  const foundation = asked.ground ? succeeded(asked.ground) : footprintOf(plot);
  if (!foundation.ok) return foundation;
  const { frame, widthM, depthM } = foundation.value;
  const seed = byName(asked.seed, 'individual', plot.building.id);
  const ranges = rangesOf(plot, frame);
  if (!ranges.ok) return ranges;
  const assembling = stage === 'building' || stage === 'rebuilding';
  const space = asked.ground && !assembling && stage !== 'ruin' && (plot.residents > 0 || plot.workers > 0)
    ? backyard(plot, ranges.value, asked.ground) : succeeded(undefined);
  if (!space.ok) return space;
  const kind = frontage(base, plot, programme, seed, widthM, depthM, body, ranges.value, space.value?.shed);
  const wing = programme.support ? undefined : kind.wings[0];
  if (wing && !standsOn(wing, widthM, depthM)) {
    return failed({ kind: 'outside-law', law: 'plot footprint', says: 'The base design extends beyond the building footprint.' });
  }
  const support = wing?.wall.name ?? programme.support;
  if (!support) return failed({ kind: 'part-not-in-yet', what: 'the load-bearing structure for this plan' });
  const material = WALL_STUFF[kindOf(support)];
  if (!material) return failed({ kind: 'part-not-in-yet', what: 'structural properties of ' + support });
  const stuff = substances.stuff({ id: material });
  if (!stuff.ok) return stuff;
  const standingM = wing ? Math.max(...kind.wings.map(part => part.base + heightOf(part))) - wing.base : kind.h;
  // source: vertical self-weight stress of a uniform wall, density times gravity times height.
  const wallStressPa = stuff.value.density.value * asked.gravityMS2 * standingM;
  if (wallStressPa >= stuff.value.strength.pushPa.value) {
    return failed({ kind: 'outside-law', law: 'wall bearing', says: 'The wall cannot carry its own weight on this world.' });
  }
  const fitted = wing ? fitRooms(wing, body, asked.ground !== undefined) : succeeded(undefined);
  const inside = fitted.ok ? fitted.value : undefined;
  const entry = asked.ground && inside
    ? fitEntrance(inside.entrance, inside.doors[0]!.widthM, body.stepRiseM, plot.ring, asked.ground)
    : succeeded(undefined);
  if (!entry.ok && (entry.error.kind !== 'outside-law' || entry.error.law !== 'building entrance')) return entry;
  const interiorFault = !fitted.ok ? fitted.error : !entry.ok ? entry.error : undefined;

  const abandonedYears = abandoned === undefined ? 0 : Math.max(0, Number(moment - abandoned) / Number(YEAR_STEPS));
  const occupiedYears = Number((abandoned !== undefined && abandoned < moment ? abandoned : moment) - built) / Number(YEAR_STEPS);
  const coverStuff = wing?.roof.matter ?? kind.main.cover;
  const ageing = { cover: coverStuff, timber: kind.main.timber, wall: kind.main.wall, wet, robbed: 0, seed, ageing: BUILDING.ageing };
  const unknown = [ageing.cover, ageing.timber, ageing.wall].find(name => !MATTER[name]);
  if (unknown) return failed({ kind: 'part-not-in-yet', what: 'weathering of ' + unknown });
  const decay = fate(abandonedYears, ageing);
  const { cover, timber, floor } = decay;
  const stripped = floor === 1 || assembling || !inside;
  const groundFloors = inside?.floors.filter(part => part.what === 'ground floor') ?? [];
  const steps = assembling || !entry.ok ? [] : entry.value?.solids ?? [];
  const surfaceYears = Number((abandoned !== undefined && abandoned < moment ? abandoned : moment) - maintained) / Number(YEAR_STEPS);
  if (assembling && !groundFloors.length) return failed({ kind: 'part-not-in-yet', what: 'the first floor of this plan' });
  const standing = { ...kind, wet };
  const stones = fallenStones(standing, decay, asked.ground);
  if (!stones.ok) return stones;
  return succeeded({
    kind: standing,
    decay,
    building: {
      plot, placement: frame, site: asked.site, reasons: [plot.why, ...kind.why], design: base.id, seed,
      built: String(built), maintained: String(maintained), stage, abandoned: abandoned === undefined ? null : String(abandoned),
      occupiedYears, abandonedYears, wallStressPa, wallStuff: material, wet,
      at: spot => houseMesh(standing, decay, surfaceYears, spot, steps, stones.value, space.value, asked.ground, assembling ? groundFloors : undefined),
      interiorFault, yard: space.value, fallenStones: stones.value.length,
      rooms: stripped ? [] : inside.rooms.map(room => ({ ...room, use: programme.room ?? room.use })),
      doors: stripped ? [] : inside.doors,
      stairs: stripped ? [] : inside.stairs,
      entrance: stripped || !entry.ok ? undefined : entry.value?.points,
      solids: [...steps, ...(stripped ? groundFloors : [...inside.panels, ...inside.floors])],
      repairShare: 1 - Math.max(cover, timber, floor),
      losses: { cover, timber, floor },
    },
  });
}
