// source: maps/*.map, rows from pole to pole of the finest giants
const MAP_ROWS = 1024;
// source: ESTIMATE, from here on a texel of the map is wider than two pixels and the clouds themselves come in
const TEXEL_PX = 2;

export const cloudsOfGiantShow = (radiusM: number, distanceM: number, focalPx: number) =>
  Math.PI * radiusM / MAP_ROWS * focalPx > TEXEL_PX * Math.max(1, distanceM - radiusM);
