import { buildSceneTwin, sampleTwinPoint, sampleClusterGlowDensity } from './merger-scene-twin';
import { starFocus } from '../../src/photometric/subsystems/starfield-frames';
import { placedStarDensity } from '../../src/photometric/subsystems/stellar-density';
import { carry, CARRY_CELLS } from '../../src/photometric/volume/carried';
import { carriedContent } from '../../src/photometric/volume/carried-gpu';
import { carriedAt } from '../../src/photometric/volume/sample-carried';
import { vtGasComponent } from '../../src/photometric/volume/scene';
import { crowdAt } from '../../src/photometric/scene/crowd';
import { withComponent } from '../../src/photometric/generated/abi';
import { describe, expect, it } from 'vitest';
import { defaultCamera } from '../../src/core/camera';
import { DustVolume } from '../../src/photometric/dust-volume';
import { SCENE_RD } from '../../src/photometric/physics/units';
import { findScenario } from '../../src/photometric/presets';
import { generateGalaxySplats, generateProceduralSplats, PRESETS, type GeneratedSplatBuffers } from '../../src/photometric/procedural';
import { isHotComponent, mapPoint, newMapSample, type DeformationMap } from '../../src/photometric/scene/deformation';
import { buildGalaxyScene } from '../../src/photometric/scene/galaxy-spec';
import { stellarPattern } from '../../src/photometric/stellar-volume';
import { CameraStarfieldRefiner, evalLocalGalaxyDensity3D, placedStars } from '../../src/photometric/subsystems/camera-starfield';
import { buildGalaxyStructureContext, evalDiscWarpZ, spiralArmAngleAtR } from '../../src/photometric/subsystems/galaxy-field';
import { metaArchetype, metaComponent, RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatArchetype, SplatComponent, VolumeKind, Word } from '../../src/photometric/types';
import { clusterPrims } from '../../src/photometric/volume/cluster';
import { VT_IDENTITY, vtLocal } from '../../src/photometric/volume/placement';
import { VtTwin, type V3 } from '../../src/photometric/volume/sample-twin';
import { starlightBudget } from '../../src/photometric/volume/starlight';
import { populationSpectraR, sampleUnresolvedStarlight3D, softplus } from './merger-starlight';

function checkBaseStars(stars: Float32Array, system: number, map: DeformationMap,
  params: GeneratedSplatBuffers['structureCtx']['params'], budget: number, tolerance: number) {
  const rest = placedStars(buildGalaxyStructureContext(params, false), null, budget);
  const words = new Uint32Array(stars.buffer, stars.byteOffset, stars.length);
  const origin = new Uint32Array(rest.buf.buffer, rest.buf.byteOffset, rest.buf.length);
  const point = newMapSample();
  let count = 0, worst = 0;
  for (let o = 0; o < stars.length; o += STRIDE) {
    if (words[o + Word.seed_id]! >>> 24 !== system) continue;
    const i = count++ * STRIDE;
    map.map(rest.buf[i]!, rest.buf[i + 1]!, rest.buf[i + 2]!, isHotComponent(metaComponent(origin[i + Word.meta]!)),
      point, true, 'star', origin[i + Word.seed_id]!);
    worst = Math.max(worst, Math.hypot(...point.x.map((v, k) => stars[o + k]! - v)));
  }
  expect(count).toBeGreaterThan(0);
  expect(count).toBe(rest.count);
  expect(worst).toBeLessThan(tolerance);
}

function lineCentroid(fn: (p: V3) => number, origin: V3, axis: V3, span: number, steps = 81): { centroid: number; weight: number } {
  let num = 0, den = 0;
  for (let i = 0; i < steps; i++) {
    const s = -span + (2 * span * i) / (steps - 1);
    const w = fn([origin[0] + s * axis[0], origin[1] + s * axis[1], origin[2] + s * axis[2]]);
    if (w > 0) {
      num += s * w;
      den += w;
    }
  }
  return { centroid: den > 0 ? num / den : NaN, weight: den * ((2 * span) / (steps - 1)) };
}

describe('one coordinate and deformation map across dust, stars, starlight, and glowing gas', () => {
  it('places, turns, and scales two galaxies apart (beyond 4.6 units) with < 1e-3 alignment and conserved mass', () => {
    const placements = [
      { centre: [-6.5, 2.4, -1.2] as [number, number, number], angleDeg: 53, scale: 1.3 },
      { centre: [8.2, -5.1, 1.8] as [number, number, number], angleDeg: -127, scale: 0.75 },
    ];
    const params = {
      ...PRESETS.spiral,
      seed: 4242,
      arms: 2,
      armStrength: 0.82,
      bar: 0.45,
      warpStrength: 0.38,
      nStellar: 4000,
      nDustEmit: 600,
      placements,
    };
    const scene = buildGalaxyScene(params);
    const data = generateProceduralSplats(params);
    expect(data.galaxies).toHaveLength(2);

    const clusters = clusterPrims(data.splats, data.count);
    expect(clusters.length).toBeGreaterThan(20);

    const { twin, gals, primList } = buildSceneTwin(data, 128);
    const patterns = gals.map(g => stellarPattern(g.ctx, 8));
    const spectra = populationSpectraR(data.splats, data.count, gals);

    const refiner = new CameraStarfieldRefiner();
    const { baseStars, baseCount } = refiner.setModel('two-placed', data.structureCtx, data.resolvedStarLum1e6LsunR);
    expect(baseCount).toBeGreaterThan(100);

    for (let gi = 0; gi < 2; gi++) {
      const g = gals[gi]!;
      const map = scene.galaxies[gi]!.map!;
      const scale = g.place.scale;
      const rMaxCanon = g.ctx.gas!.tables.maxR / g.ctx.gas!.tables.kpcPerUnit;
      const galSizeWorld = 2 * rMaxCanon * scale;
      const tolWorld = 1e-3 * galSizeWorld;

      checkBaseStars(baseStars, gi, map, scene.galaxies[gi]!.spec.params, params.nStellar, tolWorld);
      const emitterCtx = buildGalaxyStructureContext(scene.galaxies[gi]!.spec.params, false);
      expect(emitterCtx.tanPitch).toBe(g.ctx.tanPitch);
      expect(emitterCtx.warpStart).toBe(g.ctx.warpStart);

      const aloneParams = scene.galaxies[gi]!.spec.params;
      const alone = generateGalaxySplats(aloneParams, undefined, {
        exactBudgetMode: false,
        starburstGain: 1,
        dustBudget: aloneParams.nDustEmit,
      });
      const aloneTwin = buildSceneTwin({
        ...alone,
        galaxies: [{ ctx: g.ctx, place: VT_IDENTITY }],
      }, 128);

      const normalWorld: V3 = [g.place.rotation[6]!, g.place.rotation[7]!, g.place.rotation[8]!];
      const testRadii = [0.7, 1.35, 2.1, 3.1];
      for (const r of testRadii) {
        const phi = spiralArmAngleAtR(g.ctx, 0, r);
        const cx = r * Math.cos(phi), cy = r * Math.sin(phi);
        const zWarp = evalDiscWarpZ(g.ctx, r, phi);
        const mapped = mapPoint(map, [cx, cy, zWarp], false, newMapSample()).x as V3;

        const span = 0.22 * scale;
        const cDust = lineCentroid(p => sampleTwinPoint(twin, p, 0.008 * scale).dust, mapped, normalWorld, span);
        const cGas = lineCentroid(p => sampleTwinPoint(twin, p, 0.008 * scale).neb, mapped, normalWorld, span);
        const cStarlight = lineCentroid(p => sampleUnresolvedStarlight3D(twin, gals, patterns, spectra, gi, p, 0.005), mapped, normalWorld, span);
        const cStars = lineCentroid(p => evalLocalGalaxyDensity3D(data.structureCtx, p[0], p[1], p[2]).totalDens, mapped, normalWorld, span);

        expect(cDust.weight).toBeGreaterThan(0);
        expect(cGas.weight).toBeGreaterThan(0);
        expect(cStarlight.weight).toBeGreaterThan(0);
        expect(cStars.weight).toBeGreaterThan(0);

        expect(Math.abs(cDust.centroid - cStars.centroid)).toBeLessThan(tolWorld);
        expect(Math.abs(cDust.centroid - cStarlight.centroid)).toBeLessThan(tolWorld);
        expect(Math.abs(cDust.centroid - cGas.centroid)).toBeLessThan(tolWorld);
        expect(Math.abs(cStars.centroid - cGas.centroid)).toBeLessThan(tolWorld);
        expect(Math.abs(cStars.centroid - cStarlight.centroid)).toBeLessThan(tolWorld);
        expect(Math.abs(cGas.centroid - cStarlight.centroid)).toBeLessThan(tolWorld);
      }

      for (const r of [1.1, 1.8]) {
        const armPhi = spiralArmAngleAtR(g.ctx, 0, r);
        const findArmPeakPhi = (evalAt: (p: V3) => number, placed = true) => {
          let num = 0, den = 0;
          const window = 0.28;
          const nSteps = 81;

          const vals: { dPhi: number; v: number }[] = [];
          let vMin = Infinity;
          for (let k = 0; k < nSteps; k++) {
            const dPhi = -window + (2 * window * k) / (nSteps - 1);
            const phi = armPhi + dPhi;
            const zW = evalDiscWarpZ(g.ctx, r, phi);
            const rest: V3 = [r * Math.cos(phi), r * Math.sin(phi), zW];
            const p = placed ? mapPoint(map, rest, false, newMapSample()).x : rest;
            const v = evalAt(p);
            if (v < vMin) vMin = v;
            vals.push({ dPhi, v });
          }
          for (const { dPhi, v } of vals) {
            const ex = Math.max(0, v - vMin);
            num += dPhi * ex;
            den += ex;
          }
          return den > 0 ? num / den : NaN;
        };
        const phiDust = findArmPeakPhi(p => sampleTwinPoint(twin, p, 0.01 * scale).dust);
        const phiGas = findArmPeakPhi(p => sampleTwinPoint(twin, p, 0.01 * scale).neb);
        const phiStarlight = findArmPeakPhi(p => sampleUnresolvedStarlight3D(twin, gals, patterns, spectra, gi, p, 0.005));
        const phiStars = findArmPeakPhi(p => evalLocalGalaxyDensity3D(data.structureCtx, p[0], p[1], p[2]).totalDens);

        const phiDustAlone = findArmPeakPhi(p => sampleTwinPoint(aloneTwin.twin, p, .01).dust, false);
        expect(Math.abs(phiDust - phiDustAlone) * r * scale).toBeLessThan(tolWorld);
        expect(Math.abs(phiDust - phiGas) * r * scale).toBeLessThan(0.05 * scale);
        expect(Number.isFinite(phiStarlight)).toBe(true);
        expect(Number.isFinite(phiStars)).toBe(true);
      }

      let dustMassPlaced = 0, dustMassAlone = 0;
      let gasLumPlaced = 0, gasLumAlone = 0;
      const nR = 16, nPhi = 24, nZ = 15, zMax = 0.28;
      for (let ir = 0; ir < nR; ir++) {
        const r0 = (3.4 * ir) / nR, r1 = (3.4 * (ir + 1)) / nR, rc = 0.5 * (r0 + r1);
        const dA = (Math.PI * (r1 * r1 - r0 * r0)) / nPhi;
        for (let ip = 0; ip < nPhi; ip++) {
          const phi = (2 * Math.PI * (ip + 0.5)) / nPhi;
          const zW = evalDiscWarpZ(g.ctx, rc, phi);
          for (let iz = 0; iz < nZ; iz++) {
            const dz = -zMax + (2 * zMax * (iz + 0.5)) / nZ;
            const dVCanon = dA * ((2 * zMax) / nZ);
            const dVWorld = dVCanon * scale ** 3;
            const q: V3 = [rc * Math.cos(phi), rc * Math.sin(phi), zW + dz];
            const pw = mapPoint(map, q, false, newMapSample()).x as V3;
            const sPlaced = sampleTwinPoint(twin, pw, 0.012 * scale);
            const sAlone = sampleTwinPoint(aloneTwin.twin, q, 0.012);

            dustMassPlaced += (sPlaced.dust * dVWorld) / scale ** 2;
            dustMassAlone += sAlone.dust * dVCanon;
            gasLumPlaced += sPlaced.neb * dVWorld;
            gasLumAlone += sAlone.neb * dVCanon;
          }
        }
      }
      expect(Math.abs(dustMassPlaced / dustMassAlone - 1)).toBeLessThan(1e-4);
      expect(Math.abs(gasLumPlaced / gasLumAlone - 1)).toBeLessThan(1e-4);

      const words = new Uint32Array(data.splats.buffer, data.splats.byteOffset, data.splats.length);
      let hiiCompactPlaced = 0, hiiCompactAlone = 0;
      const aloneWords = new Uint32Array(alone.splats.buffer, alone.splats.byteOffset, alone.splats.length);
      for (let i = 0; i < alone.count; i++) {
        if (metaArchetype(aloneWords[i * STRIDE + Word.meta]!) === SplatArchetype.HII_NEBULA) {
          hiiCompactAlone += softplus(alone.splats[i * STRIDE + Word.log_amp]!);
        }
      }
      let glowChecked = 0;
      for (let i = 0; i < data.count; i++) {
        const o = i * STRIDE;
        if ((words[o + Word.seed_id]! >>> 24) !== gi) continue;
        if (metaArchetype(words[o + Word.meta]!) === SplatArchetype.HII_NEBULA) {
          hiiCompactPlaced += softplus(data.splats[o + Word.log_amp]!);
          if (glowChecked < 5) {
            const p: V3 = [data.splats[o]!, data.splats[o + 1]!, data.splats[o + 2]!];
            expect(sampleClusterGlowDensity(data.splats, primList, gals, gi, p)).toBeGreaterThan(0);
            glowChecked++;
          }
        }
      }
      expect(glowChecked).toBeGreaterThan(0);
      expect(Math.abs(hiiCompactPlaced / hiiCompactAlone - 1)).toBeLessThan(1e-5);

      const cam = defaultCamera(800, 600);
      cam.mode = 'fly';
      const [cx0, cy0, cz0] = g.place.centre;
      cam.flyPos = [cx0 + 0.25 * scale, cy0, cz0];
      cam.flyQuat = [0, 0, 0, 1];
      const outDyn = new Float32Array(4096 * STRIDE);
      const outW = new Float32Array(4096);
      const dynStats = refiner.updateDynamicOctree(cam, outDyn, outW, 0, 4096);
      expect(dynStats.dynamicPrimCount).toBeGreaterThan(10);
      const worker = new CameraStarfieldRefiner();
      worker.setWorkerContext('two-placed', structuredClone(data.structureCtx));
      const prefetched = worker.generatePrefetchCellsForPoses([cam], new Set(), 128);
      const ids = prefetched.flatMap(c => Array.from(new Uint32Array(c.buffer, c.offset, c.bytes && c.bytes / 4))
        .filter((_, i) => i % STRIDE === Word.seed_id).map(seed => seed >>> 24));
      expect(ids).toContain(gi);
      expect(crowdAt(data.structureCtx, g.place.centre)).toBeGreaterThan(0);
      const q: V3 = [.5, .2, 0];
      const world = mapPoint(map, q, false, newMapSample()).x;
      const local = evalLocalGalaxyDensity3D(g.ctx, ...q);
      expect(placedStarDensity(g, ...world).totalDens * scale ** 3).toBeCloseTo(local.totalDens, 6);

      const starWords = new Uint32Array(baseStars.buffer, baseStars.byteOffset, baseStars.length);
      let baseLumGi = 0;
      for (let i = 0; i < baseCount; i++) {
        if ((starWords[i * STRIDE + Word.seed_id]! >>> 24) === gi) {
          baseLumGi += softplus(baseStars[i * STRIDE + Word.log_amp]!);
        }
      }
      expect(Math.abs(baseLumGi / alone.resolvedStarLum1e6LsunR - 1)).toBeLessThan(1e-5);
    }
  }, 90000);

  it('carries dust, stars, starlight, and glowing gas through one tidal map across three merger moments and keeps mass', () => {
    const base = {
      ...findScenario('Merger: long tails')!.params,
      mBar1: 0.48, mBar2: 0.48,
      warpStrength: 0.3,
      nStellar: 3800,
      nDustEmit: 480,
    };

    const baseScene = buildGalaxyScene({ ...base, mTime: 5 });
    const refSpecs = baseScene.galaxies.map(g =>
      generateGalaxySplats(g.spec.params, undefined, {
        exactBudgetMode: false,
        starburstGain: 1,
        dustBudget: g.spec.params.nDustEmit,
      }),
    );
    const refStellarBol = starlightBudget(
      refSpecs[0]!.splats,
      refSpecs[0]!.count,
      1,
    ).bol[0]!.reduce((a, b) => a + b, 0) + starlightBudget(
      refSpecs[1]!.splats,
      refSpecs[1]!.count,
      1,
    ).bol[0]!.reduce((a, b) => a + b, 0);

    const stages = [5, 12, 24] as const;
    let sawTidalTailStars = false;
    let sawRelaxedRemnant = false;

    for (const mTime of stages) {
      const p = { ...base, mTime };
      const scene = buildGalaxyScene(p);
      const state = scene.dynamics!;
      const data = generateProceduralSplats(p);
      expect(data.galaxies).toHaveLength(2);

      for (const [gi, g] of data.galaxies!.entries()) {
        expect(vtGasComponent(g, gi).named).toBe(false);
        expect(g.carried).toBeDefined();
        expect(g.carried!.cells.length).toBeGreaterThan(0);

        expect(g.carried!.kept).toBeCloseTo(1, 10);
        expect(g.carried!.starsKept).toBeCloseTo(1, 10);
        expect(g.carried!.left).toBeCloseTo(state.gasFraction, 6);
      }

      const { twin, gals, primList } = buildSceneTwin(data, 128);
      const patterns = gals.map(g => stellarPattern(g.ctx, 8));
      const spectra = populationSpectraR(data.splats, data.count, gals);

      const refiner = new CameraStarfieldRefiner();
      const { baseStars, baseCount } = refiner.setModel(`merger-${mTime}`, data.structureCtx, data.resolvedStarLum1e6LsunR);
      expect(baseCount).toBeGreaterThan(100);

      const words = new Uint32Array(data.splats.buffer, data.splats.byteOffset, data.splats.length);
      let tidalSplats = 0;
      let expectedDiffuseR = 0;
      for (let i = 0; i < data.count; i++) {
        const o = i * STRIDE;
        const meta = words[o + Word.meta]!;
        const arch = metaArchetype(meta);
        const comp = metaComponent(meta);
        const id = words[o + Word.seed_id]! & 0xffffff;
        if (comp === SplatComponent.TIDAL) tidalSplats++;
        if (
          (arch === VolumeKind.CLUSTER && comp === SplatComponent.CLUMP) ||
          (arch === VolumeKind.STELLAR && id < 500000 &&
            (comp === SplatComponent.BULGE || comp === SplatComponent.HALO || comp === SplatComponent.BAR ||
              comp === SplatComponent.DISC || comp === SplatComponent.TIDAL))
        ) {
          expectedDiffuseR += softplus(data.splats[o + Word.log_amp]!);
        }
      }
      if (tidalSplats > 0) {
        sawTidalTailStars = true;
        const copy = data.splats.slice();
        const tags = new Uint32Array(copy.buffer);
        for (let i = Word.meta as number; i < tags.length; i += STRIDE) {
          if (metaComponent(tags[i]!) === SplatComponent.TIDAL) tags[i] = withComponent(tags[i]!, SplatComponent.DISC);
        }
        const places = gals.map(g => g.place);
        const budget = (splats: Float32Array) => starlightBudget(splats, data.count, 2, [], places).bol;
        expect(budget(data.splats)).toEqual(budget(copy));
      }
      const actualSpectraR = spectra.flat().reduce((a, b) => a + b, 0);
      expect(Math.abs(actualSpectraR / expectedDiffuseR - 1)).toBeLessThan(1e-5);

      if (mTime === 12) {
        const b = starlightBudget(data.splats, data.count, 2);

        expect(b.bol[0]!.reduce((x, y) => x + y, 0) + b.bol[1]!.reduce((x, y) => x + y, 0)).toBeGreaterThan(0.98 * refStellarBol);
      }

      for (let gi = 0; gi < 2; gi++) {
        const g = gals[gi]!;
        const map = scene.galaxies[gi]!.map!;
        const scale = g.place.scale;
        const rMaxCanon = g.ctx.gas!.tables.maxR / g.ctx.gas!.tables.kpcPerUnit;
        const galSizeWorld = 2 * rMaxCanon * scale;
        const tolWorld = 1e-3 * galSizeWorld;

        checkBaseStars(baseStars, gi, map, scene.galaxies[gi]!.spec.params, p.nStellar, tolWorld);
        expect(g.ctx.tanPitch).toBeCloseTo(Math.tan(g.ctx.params.pitchDeg * Math.PI / 180), 8);
        const cam = defaultCamera(800, 600);
        cam.mode = 'fly';
        cam.flyPos = [...g.place.centre];
        cam.flyQuat = [0, 0, 0, 1];
        expect(starFocus(cam, data.structureCtx).centre).toEqual(g.place.centre);
        let alignedSheets = 0;
        const smp = newMapSample();
        for (const r of [0.65, 1.15, 1.75, 2.45]) {
          for (let ip = 0; ip < 192; ip++) {
            if (alignedSheets >= 24) break;
            const phi = (2 * Math.PI * ip) / 192 + 0.31;
            const cx = r * Math.cos(phi), cy = r * Math.sin(phi);
            const zW = evalDiscWarpZ(g.ctx, r, phi);
            map.map(cx, cy, zW, false, smp, false, 'gas', 0);
            if ((smp.relax ?? 0) > 0.05) {
              sawRelaxedRemnant = true;
              continue;
            }
            const pw: V3 = [smp.x[0], smp.x[1], smp.x[2]];
            const pl = vtLocal(g.place, ...pw);
            const cg = twin.cgRead(gi, pl);

            if (cg.one < 0.96 || cg.thin < 0.25) continue;

            const nx = smp.J[2]!, ny = smp.J[5]!, nz = smp.J[8]!;
            const nLen = Math.hypot(nx, ny, nz);
            if (nLen < 1e-6) continue;
            const nWorld: V3 = [nx / nLen, ny / nLen, nz / nLen];

            const span = Math.min(0.14 * scale, 1.6 * g.carried!.edge * scale / CARRY_CELLS);
            const cDust = lineCentroid(pt => sampleTwinPoint(twin, pt, 0.008 * scale, gi).dust, pw, nWorld, span, 61);
            const cGas = lineCentroid(pt => sampleTwinPoint(twin, pt, 0.008 * scale, gi).neb, pw, nWorld, span, 61);
            const cLocal = lineCentroid(pt => placedStarDensity(g, ...pt).totalDens, pw, nWorld, span, 61);
            const cStar = lineCentroid(pt => sampleUnresolvedStarlight3D(twin, gals, patterns, spectra, gi, pt, 0.005), pw, nWorld, span, 61);

            if (cDust.weight <= 0 || cGas.weight <= 0 || cStar.weight <= 0) continue;
            expect(Math.abs(cDust.centroid - cGas.centroid), JSON.stringify({mTime, gi,r,ip,cDust,cGas,cStar,cg})).toBeLessThan(tolWorld);
            expect(Math.abs(cDust.centroid - cStar.centroid)).toBeLessThan(tolWorld);
            expect(Math.abs(cGas.centroid - cStar.centroid)).toBeLessThan(tolWorld);
            expect(cLocal.weight).toBeGreaterThan(0);
            expect(Math.abs(cLocal.centroid - cGas.centroid)).toBeLessThan(tolWorld);
            expect(Math.abs(cLocal.centroid - cDust.centroid)).toBeLessThan(tolWorld);
            expect(Math.abs(cLocal.centroid - cStar.centroid)).toBeLessThan(tolWorld);
            alignedSheets++;
          }
        }
        expect(alignedSheets).toBeGreaterThanOrEqual(4);

        const solo = refSpecs[gi]!;
        const soloWords = new Uint32Array(solo.splats.buffer, solo.splats.byteOffset, solo.splats.length);
        const startSlot = gi === 0 ? 0 : refSpecs[0]!.count;
        let checkedHii = 0, checkedStellar = 0;
        for (let i = 0; i < solo.count && (checkedHii < 8 || checkedStellar < 8); i++) {
          const o = i * STRIDE, mo = (startSlot + i) * STRIDE;
          const arch = metaArchetype(soloWords[o + Word.meta]!);
          const comp = metaComponent(soloWords[o + Word.meta]!);
          if (arch === SplatArchetype.HII_NEBULA && checkedHii < 8) {
            map.map(solo.splats[o]!, solo.splats[o + 1]!, solo.splats[o + 2]!, false, smp, true, 'gas', soloWords[o + Word.seed_id]!);
            const err = Math.hypot(data.splats[mo]! - smp.x[0], data.splats[mo + 1]! - smp.x[1], data.splats[mo + 2]! - smp.x[2]);
            expect(err).toBeLessThan(tolWorld);
            expect(sampleClusterGlowDensity(data.splats, primList, gals, gi, [data.splats[mo]!, data.splats[mo + 1]!, data.splats[mo + 2]!])).toBeGreaterThan(0);
            checkedHii++;
          } else if (arch === VolumeKind.STELLAR && comp === SplatComponent.DISC && checkedStellar < 8) {
            map.map(solo.splats[o]!, solo.splats[o + 1]!, solo.splats[o + 2]!, false, smp, true, 'star', soloWords[o + Word.seed_id]!);
            const err = Math.hypot(data.splats[mo]! - smp.x[0], data.splats[mo + 1]! - smp.x[1], data.splats[mo + 2]! - smp.x[2]);
            expect(err).toBeLessThan(tolWorld);

            if (Math.hypot(smp.x[0], smp.x[1], smp.x[2]) > 4.7) {
              expect(evalLocalGalaxyDensity3D(data.structureCtx, smp.x[0], smp.x[1], smp.x[2]).totalDens).toBeGreaterThan(0);
            }
            checkedStellar++;
          }
        }
        expect(checkedHii).toBeGreaterThan(0);
        expect(checkedStellar).toBeGreaterThan(0);
      }

      for (const [gi, g] of gals.entries()) {
        const f = g.carried!, h = f.edge / CARRY_CELLS;
        let starMass = 0, dustMass = 0, blurred = 0;
        for (let b = 0; b < f.cells.length / 3; b++) {
          const base = f.cells.subarray(3 * b, 3 * b + 3);
          for (let iz = 0; iz < CARRY_CELLS; iz++) for (let iy = 0; iy < CARRY_CELLS; iy++) for (let ix = 0; ix < CARRY_CELLS; ix++) {
            const local: V3 = [ix,iy,iz].map((v, k) => (base[k]! * CARRY_CELLS + v + .5) * h) as V3;
            const sample = twin.cgRead(gi, local);
            starMass += sample.stars;
            dustMass += sample.gas * f.left;
            blurred += sample.gas * f.left;
            if (!sample.one) continue;
            const height = (q: V3) => q[2] - evalDiscWarpZ(g.ctx, Math.hypot(q[0], q[1]), Math.atan2(q[1], q[0]));
            const d = height(sample.at);
            const span = Math.max(1e-4, Math.hypot(...local.map((_, k) => {
              const pt: V3 = [...local];
              pt[k]! += .25 * h;
              const above = twin.cgRead(gi, pt);
              pt[k]! -= .5 * h;
              const below = twin.cgRead(gi, pt);
              return 2 * ((above.one ? height(above.at) : d) - (below.one ? height(below.at) : d));
            })));
            const half = span / 2, r = Math.hypot(sample.at[0], sample.at[1]);
            const hDisc = Math.max(.01, patterns[gi]![11]!) * .68;
            const vert = VtTwin.sech2CdfDiff(d - half, d + half, hDisc) / span;
            starMass += Math.exp(-r / SCENE_RD) / (2 * Math.PI * SCENE_RD ** 2) * vert * sample.still * sample.thin;
            const opacity = (fp: number) => {
              const gd = twin.gasDirect(gi, sample.at, fp), hs = twin.heights(sample.at);
              const lo = gd.d - half, hi = gd.d + half;
              let kap = gd.a[3] * VtTwin.expCdfDiff(lo, hi, hs.h[3]);
              for (let k = 0; k < 3; k++) kap += (gd.a[k]! + (k ? 0 : gd.clumped)) * VtTwin.sech2CdfDiff(lo, hi, hs.h[k]!);
              return kap * sample.one * sample.thin / span;
            };
            const mass = opacity(0);
            dustMass += mass;
            blurred += opacity(h);
          }
        }
        const expectedGas = f.given * state.gasFraction;
        expect(Math.abs(dustMass * h ** 3 / expectedGas - 1)).toBeLessThan(.04);
        expect(Math.abs(blurred * h ** 3 / expectedGas - 1)).toBeLessThan(.04);
        expect(spectra[gi]![2]).toBeGreaterThan(0);
        expect(Math.abs(starMass * h ** 3 - 1)).toBeLessThan(.04);
      }
    }

    expect(sawTidalTailStars).toBe(true);
    expect(sawRelaxedRemnant).toBe(true);
  }, 120000);

  it('reads the third galaxy in its own frame with the measured generator', () => {
    const params = {
      ...PRESETS.spiral, generator: 'measured' as const, nStellar: 4800, nDustEmit: 600, warpStrength: .3,
      placements: [
        { centre: [-10, 4, 2] as V3, angleDeg: -42, scale: .8 },
        { centre: [1, 1, 0] as V3, angleDeg: 30, scale: 1 },
        { centre: [9, -4, -2] as V3, angleDeg: 79, scale: .65 },
      ],
    };
    const data = generateProceduralSplats(params);
    expect(data.galaxies).toHaveLength(3);
    expect(data.structureCtx.galaxies).toBe(data.galaxies);
    const { twin, gals, primList } = buildSceneTwin(data, 128);
    const map = buildGalaxyScene(params).galaxies[2]!.map!;
    const q: V3 = [.5, .3, evalDiscWarpZ(gals[2]!.ctx, Math.hypot(.5, .3), Math.atan2(.3, .5))];
    const p = mapPoint(map, q, false, newMapSample()).x;
    expect(Math.hypot(...twin.toLocal(2, p).map((v, k) => v - q[k]!))).toBeLessThan(1e-5);
    const sample = sampleTwinPoint(twin, p, .01, 2);
    expect(sample.dust).toBeGreaterThan(0);
    expect(sample.neb).toBeGreaterThan(0);
    expect(evalLocalGalaxyDensity3D(data.structureCtx, ...p).system).toBe(2);
    const words = new Uint32Array(data.splats.buffer, data.splats.byteOffset, data.splats.length);
    const regions = primList.filter(q => words[q.params![1]! * STRIDE + Word.seed_id]! >>> 24 === 2);
    expect(regions.length).toBeGreaterThan(0);
    for (const region of regions) {
      const row = region.params![1]! * STRIDE;
      const local = twin.toLocal(2, [data.splats[row]!, data.splats[row + 1]!, data.splats[row + 2]!]);
      expect(Math.hypot(...region.centre.map((v, k) => v - local[k]!))).toBeLessThan(1e-5);
    }
  });

  it('preserves the rest height, area and surviving star fraction on an inclined sheet', () => {
    const radius = 2.5;
    const plane = (x: number, y: number) => .15 * x - .11 * y;
    const field = carry({
      place: VT_IDENTITY, radius, plane, gas: () => 1, stars: () => 1,
      map: { map(x, y, z, _hot, out, _positionOnly, role) {
        out.x = [x + .45, y - .31, z + .2 * x + (role === 'star' ? 1 : 0)];
        out.relax = .5;
      } },
    })!;
    const x = .85, y = -.25, z = plane(x, y);
    const sample = carriedAt(field, [x + .45, y - .31, z + .2 * x])!;
    expect(sample.one).toBeGreaterThan(.96);
    expect(Math.hypot(sample.at[0] - x, sample.at[1] - y, sample.at[2] - z)).toBeLessThan(1e-3 * 2 * radius);
    expect(sample.thin).toBeCloseTo(1 / Math.hypot(1, .35, .11), 2);
    expect(sample.still).toBeCloseTo(.5 * sample.one, 3);
    expect(field.kept).toBeCloseTo(1, 10);
    expect(field.starsKept).toBeCloseTo(1, 10);
    const child = [0, 1, 2].map(k => (field.cells[k]! + .5) * field.edge) as V3;
    const content = carriedContent(field, { c: [0, 0, 0], r: 0, z: 0 });
    expect(content.level(child, field.edge / 2)).toBe(field.level);
  });

  it('keeps a carried scene out of the flat disc shader while its own shader compiles', () => {
    const dust = new DustVolume();
    Object.assign(dust, { ksPipes: {}, vt: { carries: true } });
    expect(dust.making).toBe(true);
    expect(dust.waiting).toBe(true);
    expect(dust.encode({} as GPUCommandEncoder, 0, undefined, undefined, true)).toEqual({ deposited: false, marched: false });
    Object.assign(dust, { carriedPipes: {} });
    expect(dust.waiting).toBe(false);
  });

  it('gives single placed galaxies their own local starlight box and invalidates multi-galaxy deposit keys on every galaxy', () => {
    const onePlaced = generateProceduralSplats({
      ...PRESETS.spiral,
      nStellar: 1800,
      nDustEmit: 300,
      placements: [{ centre: [4.5, -2.0, 0.8], angleDeg: 65, scale: 0.85 }],
    });
    expect(onePlaced.structureCtx.placedPopulations).toBe(true);
    expect(onePlaced.galaxies).toHaveLength(1);

    const writes: Float32Array[] = [];
    const queue = {
      writeBuffer(_buf: unknown, _off: number, data: ArrayBufferView) {
        writes.push(new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)));
      },
    } as unknown as GPUQueue;

    const dv = new DustVolume();
    (dv as unknown as { drawnBuf: object; clipBuf: object; sizeStarMap: () => boolean }).drawnBuf = {};
    (dv as unknown as { clipBuf: object }).clipBuf = {};
    (dv as unknown as { sizeStarMap: () => boolean }).sizeStarMap = () => false;

    const ism = { alfvenMach: 1, drivingB: 0.5, localIsm: 0, localBubble: 0 };
    const vol = new Float32Array(44);
    vol[15] = 0.25;
    dv.setScene({
      key: 'one-placed',
      galaxies: onePlaced.galaxies!,
      ism,
      vol,
      kpcPerUnit: 4.7,
      catalogue: { splats: onePlaced.splats, count: onePlaced.count },
    });
    dv.writeUniforms(queue, defaultCamera(800, 600), vol, true, onePlaced.structureCtx);
    const clip0 = writes[writes.length - 1]!;

    expect(clip0[27]).toBe(8);
    expect(clip0[28 + 19]).toBe(0);

    const two = generateProceduralSplats({
      ...PRESETS.spiral,
      nStellar: 1800,
      nDustEmit: 300,
      placements: [
        { centre: [-3, 0, 0], angleDeg: 0, scale: 1 },
        { centre: [3, 0, 0], angleDeg: 45, scale: 1 },
      ],
    });
    dv.setScene({
      key: 'two-a',
      galaxies: two.galaxies!,
      ism,
      vol,
      kpcPerUnit: 4.7,
      catalogue: { splats: two.splats, count: two.count },
    });
    dv.writeUniforms(queue, defaultCamera(800, 600), vol, true, two.structureCtx);
    const keyA = (dv as unknown as { depositKey: (s: number, l: number) => string }).depositKey(100, -1);

    const movedGal0 = [
      { ...two.galaxies![0]!, place: { ...two.galaxies![0]!.place, centre: [-5.5, 1.2, 0] as [number, number, number] } },
      two.galaxies![1]!,
    ];
    dv.setScene({
      key: 'two-b',
      galaxies: movedGal0,
      ism,
      vol,
      kpcPerUnit: 4.7,
      catalogue: { splats: two.splats, count: two.count },
    });
    dv.writeUniforms(queue, defaultCamera(800, 600), vol, true, two.structureCtx);
    const keyB = (dv as unknown as { depositKey: (s: number, l: number) => string }).depositKey(100, -1);
    expect(keyB).not.toBe(keyA);
  });
});
