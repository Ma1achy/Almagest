import { type WayGroundSource, groundSourceFromPlanet } from '../../../../../src/makers/built/ways';

export function makeTestPlanetSource(seed: number, radiusM = 6400): WayGroundSource {
  return groundSourceFromPlanet({
    worldAddress: `test:world:${seed}`,
    radiusM,
    heightM(dir) {
      const [x, y, z] = dir;
      return (
        35 * Math.sin(x * 7 + seed) * Math.cos(y * 6 - seed * 0.5) +
        18 * Math.cos(z * 11 + x * 5)
      );
    },
    waterSurfaceM() {
      return -12;
    },
    grip(dir) {
      return dir[2] > 0.85 ? 0.12 : 0.82;
    },
    loose(dir) {
      return dir[0] > 0 ? 0.65 : 0.15;
    },
    treeCover(dir) {
      const forest = dir[1] > 0.15 && dir[2] < 0.6;
      return forest ? { share: 0.72, heightM: 14 } : { share: 0.05, heightM: 0 };
    },
    fear(dir) {
      return Math.max(0, Math.min(0.6, 0.3 * Math.sin(dir[0] * 13 + dir[1] * 9)));
    },
  });
}
