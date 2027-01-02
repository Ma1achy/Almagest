import { describe, expect, it } from 'vitest';
import { astronomicalUnitM, lightSpeedMS, parsecM, solarRadiusM } from '../../../../../../src/core/physics/constants';
import {
  childFrame,
  convert,
  PC_PER_AU,
  PC_PER_KM,
  positionAt,
  universeFrame,
  type Frame,
  type Vec3,
} from '../../../../../../src/core/physics/frames/coordinates';
import type { FlightFrames } from '../../../../../../src/core/physics/frames/flight';
import {
  cameraFocalPx,
  cameraPlace,
  cameraRotationMatrix,
  cameraViewKey,
  defaultCamera,
  ride,
  type CameraState,
} from '../../../../../../src/engine/render/camera/flight/state';
import { extrapolateCamera } from '../../../../../../src/engine/render/camera/flight/motion';
import { cameraIn } from '../../../../../../src/engine/render/camera/flight/view-axes';
import {
  cameraFrameIn,
  clearLock,
  eyeHasNotMoved,
  fieldOfViewRad,
  lockCameraOn,
  panLockedPixels,
  projectInFrame,
  retardedMoment,
  targetRayErrorPx,
  zoomLogField,
} from '../../../../../../src/engine/render/camera/flight/lens/lock';
import { seconds, YEAR_S } from '../../../../../../src/universe/time/clock';

const PC_PER_M = PC_PER_KM / 1000;
const GALAXY_UNIT_PC = 4730;
const EARTH_R_M = 6_371_000;
const MOON_DIST_M = 384_400_000;
const MOON_R_M = 1_737_400;

function rotationZ(rad: number): number[] {
  const c = Math.cos(rad), s = Math.sin(rad);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}

function buildHillsideFrames(groundSpinRad = 0, moonOrbitRad = 0.2) {
  const universe = universeFrame();
  const galaxy = childFrame(universe, {
    id: '10/273/448/247/0',
    kind: 'galaxy',
    unitPc: GALAXY_UNIT_PC,
    cell: [10, -4, 2],
    offset: [1200, -800, 300],
    radius: 50,
  });
  const homeSystem = childFrame(galaxy, {
    id: '10/273/448/247/0>home',
    kind: 'system',
    unitPc: PC_PER_M,
    offset: [-1.7331, 0.0412, 0.0043],
    radius: 5e14,
  });
  const homePlanet = childFrame(homeSystem, {
    id: '10/273/448/247/0>home>earth',
    kind: 'body',
    unitPc: PC_PER_M,
    offset: [astronomicalUnitM, 0, 0],
    radius: 5e7,
  });
  const hillsideFrame = childFrame(homePlanet, {
    id: '10/273/448/247/0>home>earth/ground',
    kind: 'body',
    unitPc: PC_PER_M,
    offset: [0, 0, 0],
    rotation: rotationZ(groundSpinRad),
    radius: 1e7,
  });
  const moonPos: Vec3 = [
    MOON_DIST_M * Math.cos(moonOrbitRad),
    MOON_DIST_M * Math.sin(moonOrbitRad),
    1.2e7,
  ];
  const moonBody = childFrame(homePlanet, {
    id: '10/273/448/247/0>home>moon',
    kind: 'body',
    unitPc: PC_PER_M,
    offset: moonPos,
    radius: 1e7,
  });
  const moonGround = childFrame(moonBody, {
    id: '10/273/448/247/0>home>moon/ground',
    kind: 'body',
    unitPc: PC_PER_M,
    offset: [0, 0, 0],
    rotation: rotationZ(0.35),
    radius: 3e6,
  });
  const nextStarSystem = childFrame(galaxy, {
    id: '10/273/448/247/0>next',
    kind: 'system',
    unitPc: PC_PER_M,
    offset: [-1.7331 + 3.62 / GALAXY_UNIT_PC, 0.0412 + 0.5 / GALAXY_UNIT_PC, 0.0043],
    radius: 5e14,
  });
  const nextPlanet = childFrame(nextStarSystem, {
    id: '10/273/448/247/0>next>b',
    kind: 'body',
    unitPc: PC_PER_M,
    offset: [0.8 * astronomicalUnitM, -0.4 * astronomicalUnitM, 1e9],
    radius: 5e7,
  });
  const farStarSystem = childFrame(galaxy, {
    id: '10/273/448/247/0>far300',
    kind: 'system',
    unitPc: PC_PER_M,
    offset: [-1.7331 + 240 / GALAXY_UNIT_PC, 0.0412 + 180 / GALAXY_UNIT_PC, 0.0043 + 12 / GALAXY_UNIT_PC],
    radius: 5e14,
  });
  const farStarBody = childFrame(farStarSystem, {
    id: '10/273/448/247/0>far300>A',
    kind: 'body',
    unitPc: PC_PER_M,
    offset: [0, 0, 0],
    radius: 5e10,
  });

  const known: Frame[] = [
    universe, galaxy, homeSystem, homePlanet, hillsideFrame,
    moonBody, moonGround, nextStarSystem, nextPlanet, farStarSystem, farStarBody,
  ];
  const frames: FlightFrames = { scene: galaxy, known };
  const hillside = positionAt(hillsideFrame, [EARTH_R_M + 420, 120, 35]);
  const moonCrater = positionAt(moonGround, [-MOON_R_M, 12_500, -4_200]);
  const nextPlanetCoast = positionAt(nextPlanet, [EARTH_R_M, 400, -250]);
  const farStarLoop = positionAt(farStarBody, [solarRadiusM + 35_000, 0, 70_000]);

  return {
    universe, galaxy, homeSystem, homePlanet, hillsideFrame, moonBody, moonGround,
    nextStarSystem, nextPlanet, farStarSystem, farStarBody,
    frames, hillside, moonCrater, nextPlanetCoast, farStarLoop,
  };
}

function hillsideCamera(frames: FlightFrames, hillside: ReturnType<typeof positionAt>, width = 1600, height = 1600): CameraState {
  const flyPos = [...convert(hillside, frames.scene).offset] as Vec3;
  return {
    ...defaultCamera(width, height),
    mode: 'fly',
    flyPos,
    place: { at: hillside, flyPos: [...flyPos] },
    fovYDeg: 60,
  };
}

describe('Nested-frame long-lens lock and sub-millipixel f32 precision', () => {
  it('holds moon crater, next-star planet and 300 pc star loops steady to < 0.001 px from one hillside', () => {
    const world = buildHillsideFrames();
    const targets = [
      { name: 'moon crater', pos: world.moonCrater, expectedPc: MOON_DIST_M / parsecM },
      { name: 'next-star planet coast', pos: world.nextPlanetCoast, expectedPc: Math.hypot(3.62, 0.5) },
      { name: '300 pc star flare loop', pos: world.farStarLoop, expectedPc: Math.hypot(240, 180, 12) },
    ];
    const pixels: readonly (readonly [number, number])[] = [
      [0, 0],
      [799.5, -612.5],
      [-713.5, 421.5],
      [0.5, -0.5],
    ];
    const fovs = [Math.PI / 2, 1e-2, 1e-5, 1e-9, 1e-13, 1e-16];

    for (const { name, pos, expectedPc } of targets) {
      const cam = hillsideCamera(world.frames, world.hillside);
      const before = structuredClone(cam);
      const locked = lockCameraOn(cam, world.frames, pos, { hold: 'ground' });
      expect(locked.ok, name).toBe(true);
      if (!locked.ok) continue;
      expect(eyeHasNotMoved(before, cam, world.frames)).toBe(true);
      expect(locked.value.distancePc / expectedPc).toBeGreaterThan(0.95);
      expect(locked.value.distancePc / expectedPc).toBeLessThan(1.05);

      for (const fov of fovs) {
        cam.fovYDeg = (fov * 180) / Math.PI;
        for (const [px, py] of pixels) {
          const errPx = targetRayErrorPx(cam, world.frames, pos, px, py);
          expect(errPx, `${name} fov=${fov} px=(${px},${py})`).toBeLessThan(0.001);
        }
      }
    }
  });

  it('resolves a 1 km moon crater and 70 km star loop in projection without leaving the hillside', () => {
    const world = buildHillsideFrames();
    const cam = hillsideCamera(world.frames, world.hillside, 1600, 1600);
    const before = structuredClone(cam);

    const lockedMoon = lockCameraOn(cam, world.frames, world.moonCrater, { hold: 'ground' });
    expect(lockedMoon.ok).toBe(true);
    if (!lockedMoon.ok) return;
    const zoomed = zoomLogField(cam, 1e4);
    expect(zoomed.ok).toBe(true);
    expect(eyeHasNotMoved(before, cam, world.frames)).toBe(true);

    const moonRight = lockedMoon.value.axes[0];
    const rim = positionAt(world.moonGround, [
      world.moonCrater.offset[0] + 500 * moonRight[0],
      world.moonCrater.offset[1] + 500 * moonRight[1],
      world.moonCrater.offset[2] + 500 * moonRight[2],
    ]);
    const centrePx = projectInFrame(cam, world.frames, world.moonCrater)!;
    const rimPx = projectInFrame(cam, world.frames, rim)!;
    expect(centrePx.xPx).toBeCloseTo(800, 6);
    expect(centrePx.yPx).toBeCloseTo(800, 6);
    const sepPx = Math.hypot(rimPx.xPx - centrePx.xPx, rimPx.yPx - centrePx.yPx);
    const expectedSepPx = (500 / centrePx.depthM) * cameraFocalPx(cam);
    expect(sepPx / expectedSepPx).toBeCloseTo(1, 6);

    const lockedStar = lockCameraOn(cam, world.frames, world.farStarLoop, { hold: 'body' });
    expect(lockedStar.ok).toBe(true);
    if (!lockedStar.ok) return;
    cam.fovYDeg = (1e-14 * 180) / Math.PI;
    const starRight = lockedStar.value.axes[0];
    const loopFoot = positionAt(world.farStarBody, [
      world.farStarLoop.offset[0] + 70_000 * starRight[0],
      world.farStarLoop.offset[1] + 70_000 * starRight[1],
      world.farStarLoop.offset[2] + 70_000 * starRight[2],
    ]);
    const topPx = projectInFrame(cam, world.frames, world.farStarLoop)!;
    const footPx = projectInFrame(cam, world.frames, loopFoot)!;
    expect(topPx.xPx).toBeCloseTo(800, 6);
    const loopPx = Math.hypot(footPx.xPx - topPx.xPx, footPx.yPx - topPx.yPx);
    const expectedLoopPx = (70_000 / topPx.depthM) * cameraFocalPx(cam);
    expect(loopPx / expectedLoopPx).toBeCloseTo(1, 6);
  });

  it('pans by exact pixels in tangent space even at 1e-16 rad field', () => {
    const world = buildHillsideFrames();
    const cam = hillsideCamera(world.frames, world.hillside, 1600, 1600);
    const locked = lockCameraOn(cam, world.frames, world.farStarLoop);
    expect(locked.ok).toBe(true);
    cam.fovYDeg = (1e-16 * 180) / Math.PI;
    const beforeKey = cameraViewKey(cam);

    expect(panLockedPixels(cam, 12.5, -7.25)).toBe(true);
    expect(cameraViewKey(cam)).not.toBe(beforeKey);
    const projected = projectInFrame(cam, world.frames, world.farStarLoop)!;
    expect(projected.xPx).toBeCloseTo(800 - 12.5, 6);
    expect(projected.yPx).toBeCloseTo(800 + 7.25, 6);
    expect(targetRayErrorPx(cam, world.frames, world.farStarLoop, 12.5, -7.25)).toBeLessThan(0.001);
  });

  it('tracks a locked target while the hillside spins and the moon orbits, leaving unlocked flight unchanged', () => {
    const t0 = buildHillsideFrames(0, 0.2);
    const t1 = buildHillsideFrames(0.15, 0.205);

    const lockedCam = hillsideCamera(t0.frames, t0.hillside, 1600, 1600);
    const locked = lockCameraOn(lockedCam, t0.frames, t0.moonCrater, { hold: 'ground' });
    expect(locked.ok).toBe(true);
    lockedCam.fovYDeg = (1e-12 * 180) / Math.PI;

    ride(lockedCam, t1.frames);
    expect(cameraPlace(lockedCam, t1.frames).frame).toBe(t1.hillsideFrame);
    const afterProj = projectInFrame(lockedCam, t1.frames, t1.moonCrater)!;
    expect(afterProj.xPx).toBeCloseTo(800, 6);
    expect(afterProj.yPx).toBeCloseTo(800, 6);
    expect(targetRayErrorPx(lockedCam, t1.frames, t1.moonCrater, 400, -300)).toBeLessThan(0.001);

    const freeCam = hillsideCamera(t0.frames, t0.hillside, 1600, 1600);
    const rotBefore = Array.from(cameraRotationMatrix(freeCam));
    ride(freeCam, t1.frames);
    const rotAfter = Array.from(cameraRotationMatrix(freeCam));
    expect(rotAfter).not.toEqual(rotBefore);
  });

  it('computes exact light-travel delay D/c, preserves lock across cameraIn and extrapolates pan', () => {
    const world = buildHillsideFrames();
    const cam = hillsideCamera(world.frames, world.hillside, 1600, 1600);
    const locked = lockCameraOn(cam, world.frames, world.farStarLoop, { lightTime: true });
    expect(locked.ok).toBe(true);
    if (!locked.ok) return;

    const now = 0n;
    const seenAt = retardedMoment(now, locked.value.distanceM);
    const delayYears = -seconds(seenAt) / YEAR_S;
    expect(delayYears).toBeCloseTo(locked.value.distanceM / (lightSpeedMS * YEAR_S), 6);
    expect(delayYears).toBeGreaterThan(900);

    const inStar = cameraIn(cam, world.frames, world.farStarBody);
    expect(inStar.lock).toBe(cam.lock);
    expect(inStar.aim).toEqual(world.farStarLoop.offset);

    const a = structuredClone(cam);
    const b = structuredClone(cam);
    panLockedPixels(b, 4, -2);
    const ahead = extrapolateCamera(a, b, 3);
    expect(ahead.lock?.panRad[0]).toBeCloseTo(4 * b.lock!.panRad[0], 12);
    expect(ahead.lock?.panRad[1]).toBeCloseTo(4 * b.lock!.panRad[1], 12);

    clearLock(cam);
    expect(cam.lock).toBeUndefined();
    expect(cam.aim).toBeUndefined();
  });

  it('rejects coincident lock targets and invalid zoom factors with named Results', () => {
    const world = buildHillsideFrames();
    const cam = hillsideCamera(world.frames, world.hillside);
    const badLock = lockCameraOn(cam, world.frames, world.hillside);
    expect(badLock.ok).toBe(false);
    if (!badLock.ok) expect(badLock.error.kind).toBe('coincident');

    const badZoom = zoomLogField(cam, 0);
    expect(badZoom.ok).toBe(false);
    if (!badZoom.ok) expect(badZoom.error.kind).toBe('invalid-zoom');

    const tiny = zoomLogField(cam, 1e30);
    expect(tiny.ok).toBe(true);
    expect(fieldOfViewRad(cam)).toBeCloseTo(1e-17, 16);

    const sight = cameraFrameIn(cam, world.frames, world.homeSystem);
    expect(sight.locked).toBe(false);
    expect(sight.frame.id).toBe(world.homeSystem.id);
    expect(PC_PER_AU).toBeGreaterThan(0);
  });
});
