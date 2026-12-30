import { expect, it, vi } from 'vitest';
import { aimCamera, cameraEye, cameraFocalPx, cameraRotationMatrix, defaultCamera, type CameraState } from '../../../../src/engine/render/camera/flight/state';
import { positionAt, convert, PC_PER_KM, PC_PER_KPC, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import { scenarioState } from '../../engine/run/config/scenario-state';
import { twoSuns } from '../../../../src/engine/simulate/worlds/scene';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../src/engine/render/camera/optics';
import { pointRows, starSky } from '../../../../src/engine/render/light/lens/sky/points';
import { detectorUniforms, idealCamera } from '../../../../src/engine/render/camera/observe/detector';
import { makeGalaxyPopulation } from '../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { resolvedStarFracOf } from '../../../../src/makers/cosmos/galaxy/scene/stellar/populations';
import { StellarField } from '../../../../src/engine/render/points/stellar/field.gpu';
import { projectedFraction, stellarView } from '../../../../src/engine/render/camera/flight/stellar';
import { PopulationWeights } from '../../../../src/makers/cosmos/galaxy/scene/stellar/partition';
import { galaxyScale } from '../../../../src/makers/cosmos/galaxy/scene/units';
import { renderGrid } from '../../../../src/engine/render/camera/grid';
import { seenObs } from '../../../../src/engine/render/camera/senses/seen';
import { compileBandLut, resolveBandWavelengthsUm } from '../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { CameraStarfieldRefiner, generateBaseStars, joinStars } from '../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { ClusterFrame } from '../../../../src/engine/render/points/stellar/cluster-frame.gpu';
import { detectionLimit } from '../../../../src/makers/cosmos/galaxy/subsystems/stars/members';
import { tierBudgets } from '../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { starCells } from '../../../../src/makers/cosmos/galaxy/subsystems/stars/star-cells';
import { NearGroups } from '../../../../src/engine/render/points/stellar/groups.gpu';
import { nearInput, NearStars, pictureLimit, wholeSky, type NearList } from '../../../../src/makers/cosmos/galaxy/subsystems/near/stars';
import { StellarPointWriter } from '../../../../src/makers/cosmos/galaxy/subsystems/writer';
import { STELLAR_POINT_FLOATS as stride, SourceShape, GalacticComponent, SourceProvenance, Word } from '../../../../src/makers/cosmos/galaxy/types';

const session = scenarioState(1280, 720, 'milky_way');
const { params } = session, kpcPerUnit = galaxyScale(params);
const data = makeGalaxyPopulation(params), ctx = data.structureCtx;
const input = nearInput(ctx, true)!;
const system = twoSuns(), world = system.spheres.find(s => s.id === 'world')!;
const planet = convert(positionAt(system.frame, world.position), system.frame.parent!).offset;
const unitsFromKpc = (distanceKpc: number) => distanceKpc / kpcPerUnit;
// source: Julian year at the speed of light, as in ui/signs/say.ts.
const unitsFromLy = (distanceLy: number) => unitsFromKpc(distanceLy * 9.4607304725808e12 * PC_PER_KM / PC_PER_KPC);
const view = (distance: number, direction: Vec3 = [0, 0, 1]) => {
  const flyPos = planet.map((x, i) => x + direction[i]! * distance / Math.hypot(...direction)) as Vec3;
  const camera: CameraState = { ...defaultCamera(1280, 720), mode: 'fly', flyPos, flyQuat: [0, 0, 0, 1], fovYDeg: 40 };
  aimCamera(camera, planet);
  return camera;
};


const closeFieldOfViewDeg = 3;
function outsideStellarDetail(direction: Vec3): CameraState {
  const initialDistance = unitsFromLy(80000);
  const first = view(initialDistance, direction);
  const narrow = { ...first, fovYDeg: closeFieldOfViewDeg };
  const zoomRatio = cameraFocalPx(narrow) / cameraFocalPx(first);
  for (let scale = 1; scale <= zoomRatio; scale *= 2) {
    const camera = view(initialDistance * scale, direction);
    if (!starCells(stellarView(camera), ctx, 0).windows.length) return camera;
  }
  return expect.fail('Find a distance where the wide field leaves the stars in the parent.');
}

function picture(camera: CameraState) {
  const obs = seenObs(params, camera, session.obs);
  const grid = renderGrid(params, camera, obs), { lut, kExt } = compileBandLut(obs);
  const optics = new Float32Array(64);
  const config = idealCamera(PHYSICAL_CAMERA_PRESETS.ideal_space, obs, grid.pixelScaleArcsec);
  // source: renderer.updateCameraOpticsAndAutoExposure, diffraction and seeing in arcseconds.
  optics[1] = Math.hypot(.19 * 2.4 / config.apertureDiameterM, config.seeingFwhmArcsec);
  detectorUniforms(optics, config, obs, camera, params, resolveBandWavelengthsUm({ ...obs, presentMode: 2 }), 1);
  const pixel = grid.solidAngleArcsec2, focal = cameraFocalPx(camera);
  const beam = Math.max(4, optics[1]! ** 2 / pixel), detected = detectionLimit(optics, beam);
  const limit = pictureLimit(pixel, detected);
  const sky = (lists: Parameters<typeof starSky>[0]) =>
    starSky(lists, cameraEye(camera), lut, kExt, Math.sqrt(grid.sourceArea) * focal, 0, { optics, pixel });
  const members = (clusters: ClusterFrame) => {
    if (clusters.sources.length) clusters.update(camera, params.seed, detected, kpcPerUnit * (1 + obs.redshiftZ) ** 2,
      beam, { co: optics, area: pixel });
    return { records: new Float32Array(clusters.members.buf.buffer), count: clusters.members.count };
  };
  return { limit, sky, members };
}

const hip = generateBaseStars(ctx, 0, 0, 1);

it.each([100, 3000, 80000])('joins equal areas across the near reach at %i light years', distanceLy => {
  const distance = unitsFromLy(distanceLy), camera = view(distance);
  const { limit, sky } = picture(camera), eye = cameraEye(camera);
  const reach = input.reach, outside = distance > reach;
  const depth = outside ? distance : .99 * reach;
  // source: intersection of the camera's sphere with a flat sheet. Outside the galaxy, test the planet's footprint.
  const radius = outside ? reach : Math.sqrt(reach ** 2 - depth ** 2);
  expect(Math.SQRT2 * radius * cameraFocalPx(camera) / depth).toBeLessThan(camera.height / 2);
  const count = 512, field = new StellarPointWriter(count);
  const rows = new Float32Array(count * 5), stars = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const r = radius * Math.sqrt(2 * (i + .5) / count), angle = Math.PI * (3 - Math.sqrt(5)) * i;
    const x = eye[0] + r * Math.cos(angle), y = eye[1] + r * Math.sin(angle), z = eye[2] - depth;
    field.emit({ x, y, z, sx: .0005, sy: .0005, sz: .0005, qx: 0, qy: 0, qz: 0, qw: 1,
      lum1e6Lsun: .002, u0: 8, u1: 0, tauV0: 0, microDetail: 0, dustOrNeb: 0, clsId: 0,
      component: GalacticComponent.DISC, archetype: SourceShape.POINT_STAR,
      provenance: SourceProvenance.PROCEDURAL_SUB_PSF_LOD, seedId: i });
    rows.set([x, y, 0, 1 / count, 0], 5 * i);
    stars.set([6.6, z], 2 * i);
  }
  const near = new NearStars({ ...input, rows, stars, real: false, short: 0, light: [50, 0] });
  const groups = near.list(wholeSky(eye, limit));
  if (!outside) expect(groups.count).toBeGreaterThan(0);
  const base = joinStars(outside ? [field, hip] : [field], false);
  const population = new PopulationWeights(), n = base.length / stride;
  population.setResident(base, outside ? kpcPerUnit : undefined);
  const weights = population.compute(count * .002, base, new Float32Array(), new Float32Array(n), 0, n, 0, eye);
  const projected = sky([{ records: base, count: n, weight: i => weights[i]! }, groups]);
  const inside = { count: 0, flux: 0 }, beyond = { count: 0, flux: 0 };
  for (let i = 0; i < projected.count * 8; i += 8) {
    const s = projected.stars;
    const r = depth * Math.hypot(s[i]!, s[i + 1]!) / -s[i + 2]!;
    if (r < 0 || r >= Math.SQRT2 * radius) continue;
    const bin = r < radius ? inside : beyond;
    bin.count++;
    bin.flux += s[i + 4]! + s[i + 5]! + s[i + 6]!;
  }
  console.log('inside and outside at', distanceLy, 'ly', inside, beyond);
  expect(beyond.count).toBe(count / 2);
  expect(beyond.flux).toBeGreaterThan(0);
  expect(Math.abs(inside.count / beyond.count - 1)).toBeLessThan(.1);
  expect(Math.abs(inside.flux / beyond.flux - 1)).toBeLessThan(.1);
});

function galaxy(model = ctx) {
  const refiner = new CameraStarfieldRefiner();
  const { baseStars, baseCount } = refiner.setModel('map', model, data.resolvedStarLum1e6LsunR);
  const population = new PopulationWeights(), cap = tierBudgets(params.qualityTier).octreeDynamicCap;
  const dynamic = new Float32Array(cap * stride), fades = new Float32Array(baseCount + cap);
  const near = new NearStars(nearInput(model, true)!), field = new StellarField();
  const clusters = new ClusterFrame(model, undefined, true);
  const foreground = data.foreground ?? new Float32Array();
  const own = { records: foreground, count: foreground.length / stride, rows: pointRows(foreground, foreground.length / stride) };
  population.setResident(baseStars, model.params.solarNeighbourhood ? kpcPerUnit : undefined);
  return (camera: CameraState) => {
    const eye = cameraEye(camera), { limit, sky, members } = picture(camera);
    const { dynamicPrimCount } = refiner.updateDynamicOctree(stellarView(camera), dynamic, fades, baseCount, cap, false, undefined, projectedFraction(camera));
    const weights = population.compute(data.resolvedStarLum1e6LsunR, baseStars, dynamic, fades, 0, baseCount + dynamicPrimCount, 0, eye);
    const groups = near.list(wholeSky(eye, limit));
    const count = field.project(data, camera, resolvedStarFracOf(params, ctx));
    const image = sky([own, { records: baseStars, count: baseCount, weight: i => weights[i]! },
      { records: dynamic, count: dynamicPrimCount, weight: i => weights[baseCount + i]! },
      members(clusters), groups, { records: field.list, count }]);
    let resolved = 0, measured = 0, luminosity = 0;
    for (let i = 0; i < weights.length; i++) {
      const base = i < baseCount, records = base ? baseStars : dynamic;
      const offset = (base ? i : i - baseCount) * stride;
      const a = records[offset + Word.log_amp]!;
      luminosity += weights[i]! * (a <= -22 ? 0 : Math.log1p(Math.exp(a)));
      if (!weights[i]) continue;
      if (records[offset + Word.dust_or_neb]! < 0) measured++;
      else if (!base) resolved++;
    }
    const rotation = cameraRotationMatrix(camera), focal = cameraFocalPx(camera);
    let flux = 0, total = 0, visible = 0;
    for (let i = 0; i < image.count * 8; i += 8) {
      const s = image.stars, light = s[i + 4]! + s[i + 5]! + s[i + 6]!;
      total += light;
      const component = (j: number) => rotation[j]! * s[i]! + rotation[j+1]! * s[i+1]! + rotation[j+2]! * s[i+2]!;
      const depth = -component(6);
      if (Math.abs(component(0)) * focal >= depth * camera.width / 2 ||
          Math.abs(component(3)) * focal >= depth * camera.height / 2) continue;
      flux += light;
      visible++;
    }
    expect(luminosity).toBeCloseTo(data.resolvedStarLum1e6LsunR, 4);
    return { flux, total, visible, measured, resolved, field: count, near: groups.count, weights: weights.slice(0, baseCount) };
  };
}

it('keeps the light on opening the map and restores the whole procedural galaxy outside it', () => {
  const draw = galaxy(), direction: Vec3 = [.25, -.55, .8];
  const radius = unitsFromKpc(world.radiusM * system.frame.unitPc / PC_PER_KPC);
  const ground = view(radius, direction);
  const before = draw({ ...ground, aim: undefined });
  const half = Math.atan(Math.min(ground.width, ground.height) / 2 / cameraFocalPx(ground));
  const opened = draw(view(radius / Math.sin(.74 * half), direction));
  expect(before.flux).toBeGreaterThan(0);
  console.log('map opening', before.flux, opened.flux, before.total, opened.total);
  expect(Math.abs(opened.flux / before.flux - 1)).toBeLessThan(.02);
  expect(Math.abs(opened.total / before.total - 1)).toBeLessThan(.02);
  const close = draw(view(unitsFromLy(100), direction));
  const high = draw(view(unitsFromLy(3000), direction));
  expect(close.measured).toBeGreaterThan(high.measured);
  expect(high.measured).toBeGreaterThan(0);
  expect(close.resolved).toBeGreaterThan(0);
  const outside = outsideStellarDetail(direction), far = draw(outside);
  expect(far.measured).toBe(0);
  expect(far.near).toBe(0);
  expect(far.resolved).toBe(0);
  expect(far.field).toBe(0);
  expect(far.flux).toBeGreaterThan(0);
  const recovered = far.weights.filter((w, i) => w > 0 && !before.weights[i]).length;
  expect(recovered).toBeGreaterThan(0);
  const reference = galaxy({ ...ctx, params: { ...ctx.params, solarNeighbourhood: false } })(outside);
  expect(far.visible).toBe(reference.visible);
  expect(far.flux).toBe(reference.flux);
  expect(draw(ground).flux).toBeCloseTo(before.flux, 3);
});

it('resolves distant cells only when they cover the picture, including prefetched cells', () => {
  const refiner = new CameraStarfieldRefiner();
  refiner.setModel('map', ctx, data.resolvedStarLum1e6LsunR);
  const wide = outsideStellarDetail([.25, -.55, .8]);
  const narrow = { ...wide, fovYDeg: closeFieldOfViewDeg };
  const cells = (camera: CameraState) => refiner.generatePrefetchCellsForPoses([stellarView(camera)], new Set(), 100);
  expect(cells(wide)).toHaveLength(0);
  expect(cells(narrow).length).toBeGreaterThan(0);
  const cap = tierBudgets(params.qualityTier).octreeDynamicCap;
  const records = new Float32Array(cap * stride), weights = new Float32Array(cap);
  const count = (camera: CameraState) => {
    const { dynamicPrimCount } = refiner.updateDynamicOctree(stellarView(camera), records, weights, 0, cap);
    return weights.subarray(0, dynamicPrimCount).filter(w => w > 0).length;
  };
  expect(count(wide)).toBe(0);
  expect(count(narrow)).toBeGreaterThan(0);
  expect(count(wide)).toBe(0);
});

it('refreshes the resident weights for a new eye even when no octree slots are drawn', () => {
  const refiner = new CameraStarfieldRefiner(), empty = new Float32Array();
  refiner.setModel('map', ctx, data.resolvedStarLum1e6LsunR);
  const unchanged = (distanceLy: number) =>
    refiner.updateDynamicOctree(stellarView(view(unitsFromLy(distanceLy))), empty, empty, 0, 0).weightsUnchanged;
  expect(unchanged(100)).toBe(false);
  expect(unchanged(100)).toBe(true);
  expect(unchanged(3000)).toBe(false);
});

it('uses the current eye and brightness limit while a replacement list is in flight', () => {
  let reply!: (message: { data: NearList }) => void;
  vi.stubGlobal('Worker', class {
    set onmessage(handler: typeof reply) { reply = handler; }
    postMessage() {}
    terminate() {}
  });
  const near = new NearGroups(ctx, true);
  near.copies = true;
  try {
    const home = wholeSky(planet, 14), moved = wholeSky(cameraEye(view(unitsFromLy(100))), 12);
    const old = new NearStars(input).list(home), fresh = new NearStars(input).list(moved);
    near.update(home, false);
    reply({ data: old });
    near.update(moved, false);
    expect(near.pending).toBe(true);
    expect(near.copy?.length).toBe(old.count * stride);
    const light = (s: Float32Array, i: number) => Math.log1p(Math.exp(s[i * stride + Word.log_amp]!));
    const ids = (s: Float32Array) => new Uint32Array(s.buffer, s.byteOffset, s.length);
    const current = new Map<number, number>(), now = ids(fresh.records), was = ids(old.records);
    for (let i = 0; i < fresh.count; i++) current.set(now[i * stride + Word.seed_id]!, light(fresh.records, i));
    let kept = 0, error = 0;
    for (let i = 0; i < old.count; i++) {
      const actual = near.weight(i) * light(old.records, i);
      const expected = current.get(was[i * stride + Word.seed_id]!) ?? 0;
      if (actual) kept++;
      error += Math.abs(actual - expected);
    }
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(old.count);
    expect(error).toBeLessThan(1e-4);
    const outside = wholeSky(cameraEye(view(unitsFromLy(80000))));
    reply({ data: fresh });
    near.update(outside, false);
    expect(near.copy).toBeNull();
    expect(near.inverseReach).toBe(0);
  } finally {
    near.destroy();
    vi.unstubAllGlobals();
  }
});

