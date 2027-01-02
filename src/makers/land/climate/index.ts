export { climateRecordFromPlanet, type ClimateRecord } from '../../../universe/systems/air/climate/record';
export { skyOf, type ClimateSky } from '../../../universe/systems/air/climate/sky';
export { ClimateGrid, gridOf, interpolateCell } from './grid';
export { solveOnGrids } from './solve';
export { MONTHS, monthlySun, sunsOfMonth } from './solve/state';
export { CLIMATE_ZONES } from './zones';
export {
  buildWorldClimate, worldClimateSteps,
  buildWorldClimateSteps,
  sampleClimateAt,
  sampleClimateMonth,
  sampleClimateMonths,
  seasonStateAt,
  type ClimateMonthEntry,
  type ClimateSample,
  type FinerMaps,
} from './sample';
export { warmthAcross, warmthFromAfar, type WarmthFromAfar } from '../../../universe/systems/air/climate/from-afar';
export { solveClimateCycleSteps, type ClimateCycle } from './cycle';
export { routeClimateSteps, type WorldClimate } from './river-season';
