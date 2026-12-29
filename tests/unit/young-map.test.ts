import { expect, it } from 'vitest';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { PRESETS } from '../../src/photometric/procedural';
import { SECH2_RMS, youngHeight } from '../../src/photometric/physics/stellar-layers';
import { layerRipple } from '../../src/photometric/physics/gas/ripple';
import { evalYoungMidplaneZ } from '../../src/photometric/subsystems/galaxy-field';
import { SCENARIO_BY_ID } from '../../src/photometric/presets';
import { youngFace, youngPolar, youngSources } from '../../src/photometric/volume/young-map';

const place = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0] as [number, number, number], tidal: false };

it('keeps the light and the places of the associations on both maps', () => {
  const { splats } = generateProceduralSplats(PRESETS.spiral!), count = splats.length / 16;
  const rows = youngSources(splats, count, 0, 1, place);
  expect(rows.length / 5).toBeGreaterThan(100);
  const own = [0, 0, 0, 0, 0, 0];   // light, x, y of each spectrum
  for (let i = 0; i < rows.length; i += 5) for (const c of [0, 1]) {
    own[c]! += rows[i + 3 + c]!; own[2 + c]! += rows[i + 3 + c]! * rows[i]!; own[4 + c]! += rows[i + 3 + c]! * rows[i + 1]!;
  }
  expect(own[0]).toBeCloseTo(1, 4);
  expect(own[1]).toBeCloseTo(1, 4);
  const n = 256, half = 8, face = youngFace(rows, n, half).light, t = 2 * half / n, sum = [0, 0, 0, 0, 0, 0];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (const c of [0, 1]) {
    const v = face[2 * (j * n + i) + c]! * t * t;
    sum[c]! += v; sum[2 + c]! += v * ((i + .5) * t - half); sum[4 + c]! += v * ((j + .5) * t - half);
  }
  sum.forEach((v, k) => expect(Math.abs(v - own[k]!), `face ${k}`).toBeLessThan(.003));
  const na = 256, nr = 128, r0 = .0106, ln = 7.2154, polar = youngPolar(rows, na, nr, r0, ln), ring = [0, 0];
  for (let j = 0; j < nr; j++) for (let i = 0; i < na; i++) for (const c of [0, 1])
    ring[c]! += polar[2 * (j * na + i) + c]! * r0 ** 2 * (Math.exp(2 * ln * (j + 1) / nr) - Math.exp(2 * ln * j / nr)) / 2 * 2 * Math.PI / na;
  expect(ring[0]).toBeCloseTo(1, 3);
  expect(ring[1]).toBeCloseTo(1, 3);
});

it('stands the groups of young stars at their own heights, and together in the layer', () => {
  const { structureCtx: ctx } = generateProceduralSplats({ ...SCENARIO_BY_ID.get('milky_way')!.params, generator: 'measured' }), rows = ctx!.young!, stars = ctx!.youngStars!, stand = ctx!.youngStand!;
  const height = youngHeight(ctx!), n = rows.length / 5, sum = [0, 0, 0], near = [0, 0], far = [0, 0];
  for (let i = 0; i < n; i++) {
    const x = rows[5 * i]!, y = rows[5 * i + 1]!, r = Math.hypot(x, y), z = stand[2 * i]!;
    if (i % 97 === 0) expect(stars[2 * i + 1]).toBeCloseTo(evalYoungMidplaneZ(ctx!, r, Math.atan2(y, x), x, y) + layerRipple(ctx!, r * ctx!.gas!.kpcPerUnit, Math.atan2(y, x)) + height(r)[0] * z, 2);
    sum[0]! += 1; sum[1]! += z; sum[2]! += z * z;
    // Neighbours in the list belong to one complex; far out the layer is thick enough to show it.
    const c = r * 4.727 > 12 ? far : near;
    if (i + 1 < n) { c[0]! += (z - stand[2 * i + 2]!) ** 2; c[1]! += 2 * z * z; }
  }
  const rms = Math.sqrt(sum[2]! / sum[0]!), apart = [near, far].map(c => Math.sqrt(c[0]! / c[1]!));
  console.log(`rms height ${rms.toFixed(3)} of the layer's z0, mean ${(sum[1]! / sum[0]!).toFixed(3)}; neighbours apart ${apart.map(v => v.toFixed(2)).join(' inside 12 kpc, ')} outside, of unrelated ones`);
  expect(Math.abs(rms / SECH2_RMS - 1)).toBeLessThan(.05);
  expect(apart[1]).toBeLessThan(.8);
  const m = 1024, half = 4.8, t = performance.now(), { light, tall } = youngFace(rows, m, half, stand), took = performance.now() - t;
  // How high the light of one place stands, against the layer.
  let whole = 0, own = 0; const spread: number[] = [];
  for (let i = 0; i < m * m; i++) for (const c of [0, 1]) {
    const l = light[2 * i + c]!;
    if (!(l > 1e-9)) continue;
    const at = tall[4 * i + 2 * c]! / l, wide = tall[4 * i + 2 * c + 1]! / l;
    expect(wide - at * at).toBeGreaterThan(-1e-4);
    whole += l * wide; own += l * (wide - at * at); spread.push(l);
  }
  console.log(`maps ${took.toFixed(0)} ms; light of one place spreads over ${Math.sqrt(own / whole).toFixed(2)} of the layer's height`);
  expect(own / whole).toBeLessThan(.9);
});
