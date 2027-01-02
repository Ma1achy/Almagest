import type { PlotUse, TownPlot } from '../../settlements/town';
import { build, type Use } from '../architecture/build';
import { moveTo, type Way } from '../architecture/way';
import type { ShedBase } from '../architecture/shed';
import type { Range } from './footprint';
import type { RoomBody } from './rooms';

interface Programme {
  readonly use: Use;
  readonly room?: string;
  readonly support?: string;
  readonly bell?: boolean;
}

export const programmes: Readonly<Record<PlotUse, Programme | undefined>> = {
  home: { use: 'home' },
  'home-block': { use: 'home' },
  'home-shop': { use: 'shop', room: 'shop' },
  'work-smith': { use: 'workshop', room: 'workshop' },
  'work-mill': { use: 'workshop', room: 'mill' },
  'work-factory': { use: 'factory', room: 'factory' },
  'work-office': { use: 'hall', room: 'office' },
  sacred: { use: 'worship', room: 'worship', bell: true },
  'rule-hall': { use: 'hall', room: 'hall' },
  dead: { use: 'grave', room: 'grave' },
  market: { use: 'market', support: 'oak' },
  'open-green': undefined,
};

export function frontage(base: Way, plot: TownPlot, { use, bell = false }: Programme, seed: number, widthM: number, depthM: number, body: RoomBody, measured: Range[], shed?: ShedBase) {
  const { timber, party } = plot.building;
  const local = timber === undefined ? { way: base, why: [] } : moveTo(base, base.clime, { timber });
  const [upper] = measured;
  const onRoof = upper !== undefined && upper.atM[0] > 0 && upper.atM[1] > 0 &&
    upper.atM[0] + upper.widthM <= widthM && upper.atM[1] + upper.depthM <= depthM;
  const podium = onRoof && plot.storeys > 1;
  // source: architecture/buildings/kinds.ts church bell tower has three stages. Single-storey back offices follow settlements/mass.ts.
  const ranges = (onRoof && !podium ? [] : measured).map(range => ({
    ...range, bell, onRoof: podium,
    storeys: bell ? 3 : podium ? plot.storeys - 1 : measured.length > 1 ? Math.max(1, plot.storeys - 1) : 1,
  }));
  const kind = build(local.way, {
    use, seed, wealth: plot.wealth, w: widthM, d: depthM, storeys: podium ? 1 : plot.storeys,
    party: party && [...party], survey: { shed, ranges, section: 'house', widthM, depthM, stepRiseM: body.stepRiseM },
  });
  kind.why.push(...local.why);
  return kind;
}
