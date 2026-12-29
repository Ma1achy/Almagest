import { POINT_BYTES, POINT_WORDS } from '../../src/generated/abi';
import { packPoints } from '../../src/makers/galaxy/subsystems/points';
import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../../src/makers/galaxy/presets';
import { generateGalaxyScene } from '../../src/makers/galaxy/procedural';
import { sunPose } from '../../src/makers/galaxy/milky-way';
import { defaultCamera, toUnifiedPinholeCamera } from '../../src/core/camera';
import { populationWeights } from '../../src/makers/galaxy/scene/stellar-partition';
import { Word } from '../../src/makers/galaxy/types';
import { ClusterFrame, clusterLuminosityFunction, detectionLimit, memberRankStep } from '../../src/makers/galaxy/subsystems/cluster-frame';
import { associationOffset, clusterUnresolvedEmissivity, clusterUnresolvedSources, kingTable, kingTidalPerSigma, sampleKingRadius } from '../../src/makers/galaxy/subsystems/cluster-king';

const softplus = (x: number) => (x > 20 ? x : Math.log1p(Math.exp(x)));

describe('young cluster members', () => {
  it('resolves deeper with exposure and retains zero-weight slots on fade', () => {
    const g = generateGalaxyScene(SCENARIO_BY_ID.get('milky_way')!.params);
    const frame = new ClusterFrame(g.sources);
    const cam = {...defaultCamera(1280,800), orbitDistance: 100, zoom: 8};
    const co = new Float32Array(44);
    co[17] = 1000;
    const deep = detectionLimit(co, 4);
    co[17] = .0001;
    const shallow = detectionLimit(co, 4);
    expect(shallow).toBeGreaterThan(deep);
    frame.update(cam,7,deep,4.73,4);
    const n = frame.activeCount;
    expect(n).toBeGreaterThan(0);
    const stars = frame.members.buf.slice(0,n*16);
    frame.update(cam,7,shallow,4.73,4);
    expect(frame.activeCount).toBeLessThan(n);
    expect(frame.members.count).toBe(n);
    frame.update(cam,7,deep,4.73,4);
    expect(frame.members.buf.slice(0,n*16)).toEqual(stars);
    // A reused rank keeps its slot, but a seed change must redraw its
    // position. Returning to the first seed must restore even dark slots.
    frame.update(cam,8,deep,4.73,4);
    expect(frame.members.buf.slice(0,n*16)).not.toEqual(stars);
    frame.update(cam,7,deep,4.73,4);
    expect(frame.members.buf.slice(0,n*16)).toEqual(stars);
  });

  it('keeps the same cluster split at the same eye regardless of the previous view', () => {
    const g = generateGalaxyScene(SCENARIO_BY_ID.get('milky_way')!.params);
    const co = new Float32Array(44);
    co[17] = 1000; co[21] = 1; co[23] = 3; co[25] = 1; co[27] = 1;
    const base = toUnifiedPinholeCamera({...defaultCamera(1280,800), orbitDistance: 100, zoom: 8});
    const [x,y,z,w] = base.flyQuat!, c = Math.cos(.002), n = Math.sin(.002);
    // Yaw a little about the camera's own up axis, keeping the eye fixed.
    const turned: [number,number,number,number] = [x*c+z*n, y*c+w*n, z*c-x*n, w*c-y*n];
    const fly = (q: [number,number,number,number]) => ({...base, flyQuat: q});
    const warm = new ClusterFrame(g.sources, g.structureCtx);
    warm.update(fly(base.flyQuat!),7,detectionLimit(co,4),4.73,4,{co,area:1});
    warm.update(fly(turned),7,detectionLimit(co,4),4.73,4,{co,area:1});
    const cold = new ClusterFrame(g.sources, g.structureCtx);
    cold.update(fly(turned),7,detectionLimit(co,4),4.73,4,{co,area:1});
    expect(cold.activeCount).toBeGreaterThan(0);
    expect(warm.sources.map(s => s.lum1e6LsunR)).toEqual(cold.sources.map(s => s.lum1e6LsunR));
    // Even a sub-percent translation changes the foreground integral.
    const step = (dx: number) => ({...fly(turned), flyPos: base.flyPos!.map((v,k) => k ? v : v+dx) as [number,number,number]});
    const near = step(.3);
    warm.update(near,7,detectionLimit(co,4),4.73,4,{co,area:1});
    const exact = new ClusterFrame(g.sources, g.structureCtx);
    exact.update(near,7,detectionLimit(co,4),4.73,4,{co,area:1});
    expect(warm.sources.map(s => s.lum1e6LsunR)).toEqual(exact.sources.map(s => s.lum1e6LsunR));
    expect(warm.activeCount).toBe(exact.activeCount);
    // A step beyond 1% of the range integrates a new column.
    const moved = step(3);
    warm.update(moved,7,detectionLimit(co,4),4.73,4,{co,area:1});
    const fresh = new ClusterFrame(g.sources, g.structureCtx);
    fresh.update(moved,7,detectionLimit(co,4),4.73,4,{co,area:1});
    expect(fresh.activeCount).toBeGreaterThan(0);
    expect(fresh.sources.map(s => s.lum1e6LsunR)).not.toEqual(cold.sources.map(s => s.lum1e6LsunR));
    expect(warm.sources.map(s => s.lum1e6LsunR)).toEqual(fresh.sources.map(s => s.lum1e6LsunR));
  });

  it('reopens obscured sightlines when the detector goes deeper at the same eye', () => {
    const g = generateGalaxyScene(SCENARIO_BY_ID.get('milky_way')!.params);
    const camera = {...defaultCamera(1280,860), ...sunPose(0,0,40)};
    const update = (frame: ClusterFrame, electrons: number) => {
      const co = new Float32Array(44);
      co[17] = electrons;
      co[21] = 1e6;
      co[25] = co[27] = 1;
      frame.update(camera, 7, detectionLimit(co,4), 4.73, 4, {co,area:6300});
      return frame.sources.map(s => s.lum1e6LsunR);
    };
    const warm = new ClusterFrame(g.sources, g.structureCtx);
    const shallow = update(warm, 1e3);
    const deep = update(warm, 1e11);
    const fresh = new ClusterFrame(g.sources, g.structureCtx);
    expect(deep).toEqual(update(fresh, 1e11));
    expect(warm.activeCount).toBe(fresh.activeCount);
    expect(deep).not.toEqual(shallow);
    expect(update(warm, 1e3)).toEqual(shallow);
  });

  it('keeps the same global share when invisible clusters compete for capacity', () => {
    const params = SCENARIO_BY_ID.get('milky_way')!.params;
    const g = generateGalaxyScene(params);
    const camera = {...defaultCamera(3024,1890), ...sunPose(0,0,40)};
    camera.flyPos = [1.24,0,.02];
    const update = (frame: ClusterFrame, electrons: number) => {
      const co = new Float32Array(44);
      co[17] = electrons;
      co[21] = 24;
      co[25] = co[27] = 1;
      frame.update(camera,params.seed,detectionLimit(co,4),4.95,4,{co,area:6311});
      return frame.sources.map(s => s.lum1e6LsunR);
    };
    // An arbitrarily deep detector forces complete sightlines at this eye.
    // In a fresh frame the finite detector may reject a first draw early.
    const DEPTH = 3000;
    const cached = new ClusterFrame(g.sources, g.structureCtx);
    update(cached, 1e22);
    const cold = new ClusterFrame(g.sources, g.structureCtx);
    expect(update(cold,DEPTH)).toEqual(update(cached,DEPTH));
    expect(cold.activeCount).toBe(cached.activeCount);
    const demand = cold['beams'].reduce((sum, value) => sum + value, 0);
    expect(demand).toBeGreaterThan(cold.members.capacity - cold.sources.length);
  });

  it('preserves each cluster budget independently of field-star normalization', () => {
    const g = generateGalaxyScene(SCENARIO_BY_ID.get('spiral')!.params);
    const frame = new ClusterFrame(g.sources);
    const totals = frame.sources.map(s => s.lum1e6LsunR);
    const field = new Float32Array(16);
    const end = g.count + 1;
    for (const limit of [.001, 1e10, .1]) {
      frame.update(defaultCamera(1280,800), 7, limit, 4.73, 4);
      const fades = new Float32Array(end + frame.members.count).fill(1);
      const weights = populationWeights(10, field, new Float32Array(), fades, g.count, end, frame.members.count);
      frame.writeWeights(weights, end);
      expect(weights[g.count]! * softplus(0)).toBeCloseTo(10, 6);
      const resolved = new Float64Array(g.count);
      for (let j = 0; j < frame.members.count; j++) {
        const amp = frame.members.buf[16*j + Word.log_amp]!;
        if (amp > -22) resolved[frame.parentSlot(j)]! += weights[end+j]! * softplus(amp);
      }
      frame.sources.forEach(({slot}, i) => {
        expect(weights[slot]! + resolved[slot]! / totals[i]!).toBeCloseTo(1, 6);
      });
    }
  });

  it('inverts the bright tail and main sequence with one luminosity budget', () => {
    for (const age of [6, 7.7, 10.06]) {
      const lf = clusterLuminosityFunction(1,age);
      let integral = 0;
      for (let j = 0; j < 4096; j++) {
        const l = lf.top * Math.exp(-(j+.5)/128);
        const rank = lf.brighterThan(l);
        integral += l * rank / 128;
        if (j % 128 === 0) expect(lf.luminosity(rank)/l).toBeCloseTo(1,6);
      }
      expect(integral).toBeCloseTo(1,4);
    }
  });

  it('samples unit-rate Poisson arrivals across clusters', () => {
    const n = 4000, mean = new Float64Array(32);
    for (let i = 0; i < n; i++) {
      let t = 0;
      for (let j = 0; j < mean.length; j++) {
        t += memberRankStep(7,40000+i,j);
        mean[j]! += t/n;
      }
    }
    mean.forEach((m,j) => expect(Math.abs(m/(j+1)-1)).toBeLessThan(.06));
  });

  it.each(['spiral', 'milky_way', 'elliptical'])('conserves each donor in %s through zoom', id => {
    const params = SCENARIO_BY_ID.get(id)!.params;
    const g = generateGalaxyScene(params);
    const frame = new ClusterFrame(g.sources);
    expect(frame.sources.length).toBeGreaterThan(0);
    const weights = new Float32Array(g.count + frame.members.capacity);
    for (const zoom of [1,4,20,1]) {
      frame.update({...defaultCamera(1280,800), orbitDistance: 100, zoom}, params.seed, .001, 4.73,4);
      frame.writeWeights(weights,g.count);
      const resolved = new Float64Array(g.count);
      for (let k = 0; k < frame.members.count; k++) {
        resolved[frame.parentSlot(k)]! += softplus(frame.members.buf[16*k + Word.log_amp]!) * weights[g.count+k]!;
      }
      for (const source of frame.sources) {
        const slot = source.slot;
        const initial = softplus(g.sources[16*slot + Word.log_amp]!);
        expect(weights[slot]! + resolved[slot]! / initial).toBeCloseTo(1,5);
        expect(source.lum1e6LsunR / initial).toBeGreaterThanOrEqual(.099999);
      }
    }
  });

  it('resolves more than sixteen ranks and follows the faint tail below ten solar luminosities', () => {
    const g = generateGalaxyScene(SCENARIO_BY_ID.get('elliptical')!.params);
    const frame = new ClusterFrame(g.sources);
    const brightest = frame.sources.reduce((a,b) => a.lum1e6LsunR > b.lum1e6LsunR ? a : b);
    const cam = {...defaultCamera(1280,800), orbitDistance: 5, zoom: 4000,
      panGal: [...brightest.center] as [number,number,number]};
    frame.update(cam, 7, .00001, 4.73, 4);
    let count = 0, min = Infinity, prev = Infinity;
    for (let i = 0; i < frame.members.count; i++) {
      if (frame.parentSlot(i) !== brightest.slot) continue;
      const l = softplus(frame.members.buf[16*i + Word.log_amp]!);
      expect(l).toBeLessThanOrEqual(prev);
      min = Math.min(min,l);
      prev = l;
      count++;
    }
    expect(count).toBeGreaterThan(16);
    expect(min).toBeLessThan(1e-5);
  });

  it('matches the diffuse King chord to the emissivity integral in every class', () => {
    for (const c of [0.5,1.5,1]) {
      // Analytic King surface density, normalized to unit luminosity.
      const t = 10**c, w = 1 / Math.hypot(1,t);
      const rt = kingTidalPerSigma(c);
      const b = (t/rt)**2;
      const norm = b / (Math.log(1/w) - 2*(1-w) + .5*(1-w*w));
      const src = {slot: 0, seed: 7, center: [0,0,0], tidal: [rt,rt,rt], quat: [0,0,0,1],
        logAgeYr: 7, logZSolar: 0, concentration: c, lum1e6LsunR: 1} as const;
      for (const r of [0,.3,1,2,3]) {
        let column = 0;
        for (let j = 0; j < 4096; j++) {
          column += clusterUnresolvedEmissivity([src],[r,0,((j+.5)/2048-1)*rt])[0];
        }
        let surface = 0;
        for (let j = 0; j < (c === .5 ? 4 : 1); j++) {
          const [x,y] = c === .5 ? associationOffset(src.seed,j) : [0,0];
          const q = ((r-rt*x!)**2 + (rt*y!)**2) * (c === .5 ? 4 : 1);
          surface += norm! * Math.max(0,1/Math.sqrt(1+b!*q) - w!)**2 / (2*Math.PI);
        }
        expect(Math.abs(2*rt*column/4096 - surface)).toBeLessThan(.001 * Math.max(surface,.0001));
      }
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
    const g = generateGalaxyScene(SCENARIO_BY_ID.get('spiral')!.params);
    const sources = clusterUnresolvedSources(g.sources);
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

it('keeps GPU member slots exact through fade, seed, relocation and buffer replacement', () => {
  const frame = new ClusterFrame(generateGalaxyScene(SCENARIO_BY_ID.get('milky_way')!.params).sources);
  const camera = {...defaultCamera(1280, 800), orbitDistance: 100, zoom: 8};
  const memory = new Uint8Array(frame.members.buf.byteLength + 1024);
  const queue = { writeBuffer(_: GPUBuffer, offset: number, data: ArrayBuffer, start: number, length: number) {
    memory.set(new Uint8Array(data, start, length), offset);
  }};
  let buffer = {} as GPUBuffer;
  for (const [seed, limit, start] of [[7, .01, 0], [7, 1e6, 0], [8, .01, 0], [8, .01, 5], [8, .01, 5]] as const) {
    if (start && memory[0] === 255) buffer = {} as GPUBuffer;
    if (start) memory.fill(255);
    frame.update(camera, seed, limit, 4.73, 4);
    frame.upload(queue as GPUQueue, buffer, start);
    const packed = new Uint32Array(frame.members.count * POINT_WORDS);
    packPoints(packed, frame.members.buf, 0, frame.members.count);
    const src = new Uint8Array(packed.buffer);
    expect(src.length).toBeGreaterThan(0);
    expect(src.every((b, i) => memory[start * POINT_BYTES + i] === b)).toBe(true);
  }
});
