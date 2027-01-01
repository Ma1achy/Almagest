import { len, scale, unit } from '../../../core/math/vec';
import type { ShoreMap } from '../../../makers/land/waters/shore/solve';
import type { WaterCorner, WaterTile } from './tile';

// source: ESTIMATE, the highest wash of a sea runs up by about its own height; coast/map.rs runup gives half to one of it on slopes up to one in five
const REACH = 1.2;
// source: coast/sea.rs SIZES, the highest wave told stands 1.9 of the sea's height, all of it over the mean sea when it is about to break
const CREST = 1.9;
// source: OURS, ground between the corners of a tile lies this much higher than they say, seldom more
const OVER_M = 0.15;

// source: OURS, the sheet of the water goes on over the sand as high as its waves can run, close over the ground, so that a ray asks there too whether a wash has come
export function washed(tile: WaterTile, { radiusM, levelM, heightM }: ShoreMap, sea: WaterCorner): WaterTile {
  const reachM = REACH * heightM, floorsM = tile.corners.map(({ reading }) => radiusM + (reading.figureRiseM ?? 0) + levelM);
  const clearances = tile.corners.map(({ clearanceM }, i) => clearanceM > 0 ? clearanceM : floorsM[i]! - len(tile.groundM[i]!));
  const crestM = CREST * heightM;
  if (!clearances.some(c => c > -reachM)) return tile;
  if (!clearances.some(c => c <= OVER_M)) return { ...tile, crestM };
  const raisedM = clearances.map(c => Math.max(0, OVER_M - c));
  return { groundM: tile.groundM, raisedM, crestM,
    pointsM: tile.pointsM.map((point, i) => clearances[i]! > OVER_M ? point : scale(unit(tile.groundM[i]!), (clearances[i]! > 0 ? len(point) : floorsM[i]!) + raisedM[i]!)),
    corners: tile.corners.map((corner, i) => corner.clearanceM > 0 && corner.light ? corner : { ...sea, clearanceM: clearances[i]! + reachM > 0 ? 0 : -1 }) };
}
