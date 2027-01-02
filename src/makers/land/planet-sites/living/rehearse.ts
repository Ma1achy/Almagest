import { kepler3 } from '../../../../core/physics/orbits/period';
import { AU, EARTH_KG, EARTH_M, SUN_KG } from '../../../../universe/systems/record';
import { climateRecordFromPlanet } from '../../climate';
import { ClimateGrid } from '../../climate/grid';
import { solveOnGrids } from '../../climate/solve';
import { broad, lapse, large } from './globe';
import { WORLDS, wet } from './record';

export function* rehearseGround(): Generator<void, object> {
  const planet = WORLDS.wet;
  const record = climateRecordFromPlanet(planet, EARTH_M, { lapseKM: lapse(planet), hasWater: wet(planet) });
  record.sky.yearS = kepler3(AU, SUN_KG + EARTH_KG);
  const grid = new ClimateGrid(8);
  yield;
  yield* solveOnGrids(record, d => broad(large(planet, d), 0, planet), {}, grid, true);
  return {};
}
