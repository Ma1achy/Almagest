import { describe, expect, it } from 'vitest';
import { defaultCamera, toUnifiedPinholeCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { ClusterFrame } from '../../../../../../src/engine/render/points/stellar/cluster-frame.gpu';
import { sunPose } from '../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { SCENARIO_BY_ID } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { generateProceduralSplats } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { populationWeights } from '../../../../../../src/makers/cosmos/galaxy/scene/stellar/partition';
import { clusterSources, clusterUnresolvedEmissivity } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/cluster-king';
import { detectionLimit } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/members';
import { Word } from '../../../../../../src/makers/cosmos/galaxy/types';

const softplus = (x: number) => (x > 20 ? x : Math.log1p(Math.exp(x)));

describe('cluster records without splats', () => {
  it('resolves deeper with exposure and keeps stable slots from ctx.clusters alone', () => {
    const g = generateProceduralSplats(SCENARIO_BY_ID.get('milky_way')!.params);
    const frame = new ClusterFrame(g.structureCtx);
    const cam = { ...defaultCamera(1280, 800), orbitDistance: 100, zoom: 8 };
    const co = new Float32Array(44);
    co[17] = 1000;
    const deep = detectionLimit(co, 4);
    co[17] = 0.0001;
    const shallow = detectionLimit(co, 4);
    expect(shallow).toBeGreaterThan(deep);
    frame.update(cam, 7, deep, 4.73, 4);
    const n = frame.activeCount;
    expect(n).toBeGreaterThan(0);
    const stars = frame.members.buf.slice(0, n * 16);
    frame.update(cam, 7, shallow, 4.73, 4);
    expect(frame.activeCount).toBeLessThan(n);
    expect(frame.members.count).toBe(n);
    frame.update(cam, 7, deep, 4.73, 4);
    expect(frame.members.buf.slice(0, n * 16)).toEqual(stars);
  });

  it('keeps the same cluster split at the same eye regardless of the previous view', () => {
    const g = generateProceduralSplats(SCENARIO_BY_ID.get('milky_way')!.params);
    const co = new Float32Array(44);
    co[17] = 1000; co[21] = 1; co[23] = 3; co[25] = 1; co[27] = 1;
    const base = toUnifiedPinholeCamera({ ...defaultCamera(1280, 800), orbitDistance: 100, zoom: 8 });
    const [x, y, z, w] = base.flyQuat!, c = Math.cos(0.002), n = Math.sin(0.002);
    const turned: [number, number, number, number] = [x * c + z * n, y * c + w * n, z * c - x * n, w * c - y * n];
    const fly = (q: [number, number, number, number]) => ({ ...base, flyQuat: q });
    const warm = new ClusterFrame(g.structureCtx);
    warm.update(fly(base.flyQuat!), 7, detectionLimit(co, 4), 4.73, 4, { co, area: 1 });
    warm.update(fly(turned), 7, detectionLimit(co, 4), 4.73, 4, { co, area: 1 });
    const cold = new ClusterFrame(g.structureCtx);
    cold.update(fly(turned), 7, detectionLimit(co, 4), 4.73, 4, { co, area: 1 });
    expect(cold.activeCount).toBeGreaterThan(0);
    expect(warm.sources.map(s => s.lum1e6LsunR)).toEqual(cold.sources.map(s => s.lum1e6LsunR));
  });

  it('reopens obscured sightlines when the detector goes deeper', () => {
    const g = generateProceduralSplats(SCENARIO_BY_ID.get('milky_way')!.params);
    const camera = { ...defaultCamera(1280, 860), ...sunPose(0, 0, 40) };
    const update = (frame: ClusterFrame, electrons: number) => {
      const co = new Float32Array(44);
      co[17] = electrons; co[21] = 1e6; co[25] = co[27] = 1;
      frame.update(camera, 7, detectionLimit(co, 4), 4.73, 4, { co, area: 6300 });
      return frame.sources.map(s => s.lum1e6LsunR);
    };
    const warm = new ClusterFrame(g.structureCtx);
    const shallow = update(warm, 1e3);
    const deep = update(warm, 1e11);
    const fresh = new ClusterFrame(g.structureCtx);
    expect(deep).toEqual(update(fresh, 1e11));
    expect(warm.activeCount).toBe(fresh.activeCount);
    expect(deep).not.toEqual(shallow);
    expect(update(warm, 1e3)).toEqual(shallow);
  });

  it.each(['spiral', 'milky_way', 'elliptical'])('conserves every cluster budget in %s through zoom', id => {
    const params = SCENARIO_BY_ID.get(id)!.params;
    const g = generateProceduralSplats(params);
    const frame = new ClusterFrame(g.structureCtx);
    const initial = clusterSources(g.structureCtx);
    expect(frame.sources.length).toBeGreaterThan(0);
    expect(frame.sources.length).toBe(initial.length);
    const offset = initial.length;
    const weights = new Float32Array(offset + frame.members.capacity);
    for (const zoom of [1, 4, 20, 1]) {
      frame.update({ ...defaultCamera(1280, 800), orbitDistance: 100, zoom }, params.seed, 0.001, 4.73, 4);
      frame.writeWeights(weights, offset);
      const resolved = new Float64Array(offset);
      for (let k = 0; k < frame.members.count; k++) {
        resolved[frame.parentSlot(k)]! += softplus(frame.members.buf[16 * k + Word.log_amp]!) * weights[offset + k]!;
      }
      frame.sources.forEach((source, i) => {
        const total = initial[i]!.lum1e6LsunR;
        expect(weights[source.slot]! + resolved[source.slot]! / total).toBeCloseTo(1, 5);
        expect(source.lum1e6LsunR / total).toBeGreaterThanOrEqual(0.099999);
      });
    }
  });

  it('preserves each cluster budget independently of field-star normalization and integrates King emissivity', () => {
    const g = generateProceduralSplats(SCENARIO_BY_ID.get('spiral')!.params);
    const frame = new ClusterFrame(g.structureCtx);
    const totals = frame.sources.map(s => s.lum1e6LsunR);
    const offset = totals.length + 1;
    const field = new Float32Array(16);
    for (const limit of [0.001, 1e10, 0.1]) {
      frame.update(defaultCamera(1280, 800), 7, limit, 4.73, 4);
      const fades = new Float32Array(offset + frame.members.count).fill(1);
      const weights = populationWeights(10, field, new Float32Array(), fades, totals.length, offset, frame.members.count);
      frame.writeWeights(weights, offset);
      expect(weights[totals.length]! * softplus(0)).toBeCloseTo(10, 6);
      const resolved = new Float64Array(totals.length);
      for (let j = 0; j < frame.members.count; j++) {
        const amp = frame.members.buf[16 * j + Word.log_amp]!;
        if (amp > -22) resolved[frame.parentSlot(j)]! += weights[offset + j]! * softplus(amp);
      }
      frame.sources.forEach(({ slot }, i) => {
        expect(weights[slot]! + resolved[slot]! / totals[i]!).toBeCloseTo(1, 6);
      });
    }

    const s = [...clusterSources(g.structureCtx)].sort((a, b) => b.lum1e6LsunR - a.lum1e6LsunR)[0]!;
    const n = 48, ext = s.tidal.map(t => t * 1.02);
    let sum = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
      const lx = (((i + 0.5) / n) * 2 - 1) * ext[0]!;
      const ly = (((j + 0.5) / n) * 2 - 1) * ext[1]!;
      const lz = (((k + 0.5) / n) * 2 - 1) * ext[2]!;
      const [qx, qy, qz, qw] = s.quat;
      const tx = 2 * (qy * lz - qz * ly), ty = 2 * (qz * lx - qx * lz), tz = 2 * (qx * ly - qy * lx);
      const p: [number, number, number] = [
        s.center[0] + lx + qw * tx + (qy * tz - qz * ty),
        s.center[1] + ly + qw * ty + (qz * tx - qx * tz),
        s.center[2] + lz + qw * tz + (qx * ty - qy * tx),
      ];
      sum += clusterUnresolvedEmissivity([s], p)[0];
    }
    sum *= (8 * ext[0]! * ext[1]! * ext[2]!) / n ** 3;
    expect(Math.abs(sum / s.lum1e6LsunR - 1)).toBeLessThan(0.03);
  });
});
