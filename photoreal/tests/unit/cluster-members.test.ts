import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { metaArchetype } from '../../src/photometric/generated/abi';
import { RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, Word } from '../../src/photometric/types';
import { CLUSTER_MEMBERS, clusterMemberLuminosities, memberRanks } from '../../src/photometric/subsystems/star-clusters';
import { clusterUnresolvedEmissivity, clusterUnresolvedSources, kingTable, sampleKingRadius } from '../../src/photometric/subsystems/cluster-king';

const softplus = (x: number) => (x > 20 ? x : Math.log1p(Math.exp(x)));

describe('young cluster members', () => {
  it('ranks the brightest stars below the cluster total', () => {
    for (const lum of [1e-4, 1e-2, 0.1, 1, 30]) {
      for (const age of [6, 6.8, 7.8]) {
        const l = clusterMemberLuminosities(lum, age);
        const sum = l.reduce((a, b) => a + b, 0);
        if (lum >= 1e-2) expect(sum).toBeGreaterThan(0);
        // Sixteen stars of an L^-2 function over four decades: at most H16/ln(1e4).
        expect(sum).toBeLessThan(0.37 * lum);
        for (let j = 1; j < CLUSTER_MEMBERS; j++) {
          if (l[j]! > 0) expect(l[j]!).toBeLessThan(l[j - 1]!);
          expect(l[j]! === 0 || l[j]! >= 1e-8).toBe(true);
        }
      }
    }
    expect(clusterMemberLuminosities(0, 6.5).every(v => v === 0)).toBe(true);
  });

  it('draws each cluster\'s stars from the luminosity function, not one template', () => {
    // Poisson arrival ranks: T_j has mean j + 1 over many clusters.
    const n = 4000, mean = new Float64Array(CLUSTER_MEMBERS);
    for (let i = 0; i < n; i++) memberRanks(7, 40000 + i).forEach((t, j) => { mean[j]! += t / n; });
    mean.forEach((m, j) => expect(Math.abs(m / (j + 1) - 1)).toBeLessThan(.06));
    const a = clusterMemberLuminosities(.05, 6.6, undefined, memberRanks(7, 40001));
    const b = clusterMemberLuminosities(.05, 6.6, undefined, memberRanks(7, 40002));
    expect(a[0]).not.toBe(b[0]);
    expect(a.reduce((x, y) => x + y, 0)).toBeLessThanOrEqual(.9 * .05);
  });

  it.each(['spiral', 'milky_way'])('conserves each donor\'s light in %s', id => {
    const params = SCENARIO_BY_ID.get(id)!.params;
    const g = generateProceduralSplats(params, { obRootDonorSceneRevision: 'members' });
    const f = g.splats;
    const w = new Uint32Array(f.buffer, f.byteOffset, f.length);
    const lum = (i: number) => softplus(f[i * RADIATIVE_SPLAT_3D_FLOATS + Word.log_amp]!);
    const members = new Map<number, number>();
    const n = f.length / RADIATIVE_SPLAT_3D_FLOATS;
    let count = 0;
    for (let i = 0; i < n; i++) {
      const seed = w[i * RADIATIVE_SPLAT_3D_FLOATS + Word.seed_id]!;
      if (seed < 1 << 22 || seed >= (1 << 22) + (1 << 21)) continue;
      if (metaArchetype(w[i * RADIATIVE_SPLAT_3D_FLOATS + Word.meta]!) !== SplatArchetype.POINT_STAR) continue;
      const rank = (seed >= (1 << 22) + (1 << 20) ? 1e6 : 0) + Math.floor((seed - (1 << 22)) % (1 << 20) / CLUSTER_MEMBERS);
      members.set(rank, (members.get(rank) ?? 0) + lum(i));
      count++;
    }
    expect(count).toBeGreaterThan(0);
    const donors = g.obRootDonors!;
    expect(donors.length).toBeGreaterThan(0);
    for (const d of donors) {
      const total = lum(d.macroIndex) + (members.get(d.id.candidateIndex) ?? 0);
      expect(total).toBeCloseTo(d.luminosity1e6LsunR, 5);
      expect(Math.abs(total / d.luminosity1e6LsunR - 1)).toBeLessThan(1e-4);
    }
  });

  it('places members by the King density and keeps the rest as a field', () => {
    // Sampled radii follow the tabulated King mass profile.
    for (const c of [0.5, 1.0, 1.5]) {
      const { cdf } = kingTable(c);
      const n = 4000;
      const r = Array.from({ length: n }, (_, i) => sampleKingRadius(c, (i + .5) / n)).sort((a, b) => a - b);
      for (const q of [.1, .5, .9]) {
        const k = Math.round(q * 1024);
        const below = r.filter(x => x <= k / 1024).length / n;
        expect(Math.abs(below - cdf[k]!)).toBeLessThan(.01);
      }
      expect(r[n - 1]!).toBeLessThanOrEqual(1);
    }
    // The unresolved field integrates to each record's luminosity.
    const g = generateProceduralSplats(SCENARIO_BY_ID.get('spiral')!.params);
    const sources = clusterUnresolvedSources(g.splats);
    expect(sources.length).toBeGreaterThan(0);
    const s = [...sources].sort((a, b) => b.lum1e6LsunR - a.lum1e6LsunR)[0]!;
    const n = 48, ext = s.tidal.map(t => t * 1.02);
    let sum = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
      // Integrate in the record frame: the quaternion only rotates.
      const lx = ((i + .5) / n * 2 - 1) * ext[0]!, ly = ((j + .5) / n * 2 - 1) * ext[1]!, lz = ((k + .5) / n * 2 - 1) * ext[2]!;
      const [qx, qy, qz, qw] = s.quat;
      const tx = 2 * (qy * lz - qz * ly), ty = 2 * (qz * lx - qx * lz), tz = 2 * (qx * ly - qy * lx);
      const p: [number, number, number] = [
        s.center[0] + lx + qw * tx + (qy * tz - qz * ty),
        s.center[1] + ly + qw * ty + (qz * tx - qx * tz),
        s.center[2] + lz + qw * tz + (qx * ty - qy * tx)];
      sum += clusterUnresolvedEmissivity([s], p)[0];
    }
    sum *= 8 * ext[0]! * ext[1]! * ext[2]! / n ** 3;
    expect(Math.abs(sum / s.lum1e6LsunR - 1)).toBeLessThan(.03);
  });
});
