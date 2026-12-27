import { expect, it } from 'vitest';
import { PRESETS } from '../../../src/makers/galaxy/procedural';
import { buildGalaxyScene } from '../../../src/makers/galaxy/scene/galaxy-spec';
import { vtPlace, vtPose, type VtPlace } from '../../../src/makers/galaxy/scene/placement';
import { VT_DUST, VT_GAMER, VtTwin, type V3 } from '../../../src/engine/volume/sample-twin';
import { buildFixture, lcg } from '../vt-fixture';

/** Dust at points fixed in a galaxy that stands at `place`: the pattern's factor, and the density in the galaxy's own units. */
function dustAt(place: VtPlace, points: V3[]) {
  const twin = new VtTwin(buildFixture(vtPose(place), 1).twin);
  const { rotation: R, scale, centre } = place;
  return points.map(l => {
    const p = [0, 1, 2].map(c => centre[c]! + scale * (R[c]! * l[0] + R[3 + c]! * l[1] + R[6 + c]! * l[2])) as V3;
    const fp = 0.002 * scale, ray = { o: p, d: [0, 0, 1] as V3, t0: 0, t1: 1e-3, fp0: fp, fpRate: 0, jitter: 0.5 };
    const span = twin.vtNext(twin.vtBegin(ray), true);
    expect(span.n).toBe(1);
    const x = twin.vtSample(span, p, fp, VT_DUST | VT_GAMER);
    return { phi: x.phi[1], density: x.kappa.reduce((a, b) => a + b, 0) * scale };
  });
}

it('keeps the dust at a point fixed in a galaxy when a merger moves and turns the galaxy', () => {
  const u = lcg(7), points = Array.from({ length: 60 }, () => {
    const r = 0.3 + 2 * u(), a = 2 * Math.PI * u();
    return [r * Math.cos(a), r * Math.sin(a), 0.04 * (u() - 0.5)] as V3;
  });
  const at = (mStage: number) => buildGalaxyScene({ ...PRESETS.antennae_merger, mStage }).galaxies.map(g => vtPlace(g.map));
  const early = at(-1), late = at(0.9);
  const home = dustAt({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0], tidal: false }, points);
  // The pattern is really on, and differs from point to point.
  expect(Math.max(...home.map(x => x.phi)) / Math.min(...home.map(x => x.phi))).toBeGreaterThan(5);
  early.forEach((a, i) => {
    const b = late[i]!;
    expect(Math.hypot(...a.centre.map((x, k) => x - b.centre[k]!))).toBeGreaterThan(0.05);
    for (const place of [a, b, { ...b, rotation: turned(b.rotation) }]) dustAt(place, points).forEach((x, k) => {
      expect(x.phi / home[k]!.phi).toBeCloseTo(1, 2);
      expect(x.density / home[k]!.density).toBeCloseTo(1, 2);
    });
  });
});

/** The galaxy turned by one radian about a tilted axis. */
function turned(R: number[]) {
  const c = Math.cos(1), s = Math.sin(1), n = [0.6, 0, 0.8], M = [0, 1, 2].flatMap(i => [0, 1, 2].map(j =>
    (i === j ? c : 0) + (1 - c) * n[i]! * n[j]! + s * [[0, -n[2]!, n[1]!], [n[2]!, 0, -n[0]!], [-n[1]!, n[0]!, 0]][i]![j]!));
  return [0, 1, 2].flatMap(i => [0, 1, 2].map(j => [0, 1, 2].reduce((a, k) => a + R[3 * i + k]! * M[3 * k + j]!, 0)));
}
