import { mat3ToQuat } from '../../core/physics/frames/rotation';
import { move, universeFrame, UNIVERSE_CELL_PC, type Vec3 } from '../../core/physics/frames/coordinates';
import { cameraFocalPx, cameraRotationMatrix, defaultCamera, type CameraState } from '../../engine/render/camera/flight/state';
import { FlatScene } from '../../engine/render/debug-picture/scene';
import { makeFrame } from '../../engine/render/frame/world';
import { emptyWebSelection, webLevel } from '../../engine/render/level/web';
import { seaLevel } from '../../engine/render/waters/level';
import { MARK_STRIDE } from '../../engine/render/web/cell-marks';
import { WebSea } from '../../engine/render/web/sea';
import { WebTree } from '../../engine/render/web/tree';
import { DEBUG } from '../../engine/run/config/debug-overlay';
import { buildMipChain, footprintFromJacobian, sampleMipAnisotropic } from '../../engine/run/level/filter';
import {
  compareProjectedFrames,
  compareWarpedPictures,
  projectWorldPoint,
  summarizeWay,
  type CameraSnapshot,
  type PictureGrid,
  type PopFinding,
  type ProjectedMark,
  type WaySummary,
} from '../../engine/run/level/pops';
import { groundJobs } from '../../kinds/land/planet/land/page/work';
import { pageMaker } from '../../kinds/land/planet/land/page/maker';
import { planetPlan } from '../../kinds/land/planet/requests';
import { answer } from '../../engine/run/jobs/crew';
import { Jobs } from '../../engine/run/jobs/queue';
import { groundOf } from '../../engine/simulate/surface/frame';
import { systemFrames } from '../../engine/simulate/worlds/scene';
import type { GroundBody } from '../../engine/render/level/system';
import type { Eye } from '../../engine/render/level/world';
import { HOME } from '../../universe/address/home';
import { NOW, openCatalogue, placeOf } from '../../universe/catalogue';
import { LEAST } from '../../universe/catalogue/hosts';
import { AU } from '../../universe/systems/record';
import { makeSystem } from '../../universe/systems/make';
import { FlatBodies } from '../bodies';
import { webCentreMpc } from '../flight/web';
import { galaxyIn } from '../galaxy/frame';
import { OpenGalaxies } from '../galaxy/galaxies';
import { BareSelection } from '../selection';
import { placed, systemFrame } from '../star-systems/scene';
import { SIDE } from '../things/ground';
import { OpenUniverse } from '../world';

export type StandardWay = 'web' | 'into-galaxy' | 'to-star' | 'orbit-to-ground' | 'turn';
export const STANDARD_WAYS: readonly StandardWay[] = ['web', 'into-galaxy', 'to-star', 'orbit-to-ground', 'turn'];

export interface PlantedCheck {
  readonly name: string;
  readonly caught: boolean;
  readonly cause?: string;
  readonly size: number;
}

export interface UnseenReport {
  readonly seed: number;
  readonly ways: readonly WaySummary[];
  readonly totalPops: number;
  readonly maxPopSize: number;
  readonly maxTravelPx: number;
  readonly totalLateMs: number;
  readonly totalStillChanges: number;
  readonly planted?: { readonly passed: boolean; readonly checks: readonly PlantedCheck[] };
}

function flyCam(root: ReturnType<typeof universeFrame>, eyeMpc: Vec3, lookAtMpc: Vec3, width = 640, height = 360, fovYDeg = 55): CameraState {
  const dx = lookAtMpc[0] - eyeMpc[0], dy = lookAtMpc[1] - eyeMpc[1], dz = lookAtMpc[2] - eyeMpc[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const fx = dx / len, fy = dy / len, fz = dz / len;
  let rx = -fy, ry = fx, rz = 0;
  const rLen = Math.hypot(rx, ry);
  if (rLen < 1e-5) { rx = 1; ry = 0; } else { rx /= rLen; ry /= rLen; }
  const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;
  const place = placeOf(eyeMpc);
  const flyPos: [number, number, number] = [
    place.cell[0] * UNIVERSE_CELL_PC + place.offset[0],
    place.cell[1] * UNIVERSE_CELL_PC + place.offset[1],
    place.cell[2] * UNIVERSE_CELL_PC + place.offset[2],
  ];
  return {
    ...defaultCamera(width, height),
    mode: 'fly',
    fovYDeg,
    flyPos,
    place: { at: { frame: root, ...place }, flyPos: [...flyPos] },
    flyQuat: mat3ToQuat([rx, ry, rz, ux, uy, uz, -fx, -fy, -fz]),
  };
}

function snapshotOf(cam: CameraState, eyeMpc: Vec3): CameraSnapshot {
  const rot = cameraRotationMatrix(cam);
  return {
    eyeMpc,
    right: [rot[0]!, rot[1]!, rot[2]!],
    down: [rot[3]!, rot[4]!, rot[5]!],
    back: [rot[6]!, rot[7]!, rot[8]!],
    focalPx: cameraFocalPx(cam),
    widthPx: cam.width,
    heightPx: cam.height,
  };
}

function extractWebMarks(tree: WebTree, origin: Vec3, chosen: ReturnType<typeof emptyWebSelection>['chosenCells'], snap: CameraSnapshot): ProjectedMark[] {
  const marks: ProjectedMark[] = [];
  for (const cell of chosen) {
    const built = tree.marksFor(cell, 0);
    const floats = new Float32Array(built.words.buffer, built.words.byteOffset, built.words.length);
    const direct = cell.resolved || !built.summaries.length;
    const gals = direct ? tree.galaxiesOf(cell) : undefined;
    for (let i = 0; i < built.markCount; i++) {
      const at = i * MARK_STRIDE;
      const wx = origin[0] + (floats[at]! + floats[at + 4]!) * tree.unitMpc;
      const wy = origin[1] + (floats[at + 1]! + floats[at + 5]!) * tree.unitMpc;
      const wz = origin[2] + (floats[at + 2]! + floats[at + 6]!) * tree.unitMpc;
      const proj = projectWorldPoint(snap, [wx, wy, wz]);
      if (!proj) continue;
      const id = direct ? `g:${gals![i]}` : i < cell.node.top.length ? `g:${cell.node.top[i]}` : undefined;
      const light = direct
        ? tree.lightSun[gals![i]!]!
        : i < cell.node.top.length
          ? tree.lightSun[cell.node.top[i]!]!
          : built.summaries.at(i - cell.node.top.length).summedLightSun;
      marks.push({
        id,
        place: cell.address,
        level: `web-L${cell.level}`,
        worldMpc: [wx, wy, wz],
        screenPx: proj.screenPx,
        depthMpc: proj.depthMpc,
        light: Math.max(1e-6, light),
        radiusPx: floats[at + 8]!,
      });
    }
  }
  return marks;
}

function runWebWay(seed: number): WaySummary {
  const sky = openCatalogue({ seed, fieldRoom: 90e6 });
  const root = universeFrame();
  const origin = placeOf(webCentreMpc).cell;
  const space = { frame: root, cell: origin };
  const tree = new WebTree(origin);
  const sea = new WebSea(seed, tree.unitMpc, origin);
  sky.around(placeOf(webCentreMpc), 16, NOW, LEAST[2]!, (cell, rows) => {
    tree.addTile(cell, rows);
    sea.put(cell, sky.tileStands(cell));
  });
  tree.ensureBuilt();
  const frames = { scene: root, known: [root] };

  const sampleAt = (eyeMpc: Vec3) => {
    const cam = flyCam(root, eyeMpc, webCentreMpc);
    const sel = emptyWebSelection();
    makeFrame(
      { roots: ['web', 'sea'], spaces: [space], levels: { web: webLevel({ tree, space, camera: cam, selection: sel }), sea: seaLevel(sea, space, cam, sel) } },
      { address: 'web', time: 0n, camera: cam, frames },
      { errorPx: 1, budget: 8192 },
      new FlatScene(),
    );
    const snap = snapshotOf(cam, eyeMpc);
    return { snap, marks: extractWebMarks(tree, origin, sel.chosenCells, snap) };
  };

  const distances = [95, 85, 76, 68, 60, 52, 46, 40];
  const comparisons = [];
  const lateMs: number[] = [];
  let prev = sampleAt([webCentreMpc[0], webCentreMpc[1], webCentreMpc[2] + distances[0]!]);
  for (let i = 1; i < distances.length; i++) {
    const next = sampleAt([webCentreMpc[0], webCentreMpc[1], webCentreMpc[2] + distances[i]!]);
    comparisons.push(compareProjectedFrames(prev.snap, next.snap, prev.marks, next.marks, i));
    lateMs.push(0);
    prev = next;
  }
  let stillChanges = 0;
  for (let s = 0; s < 3; s++) {
    const still = sampleAt([webCentreMpc[0], webCentreMpc[1], webCentreMpc[2] + distances.at(-1)!]);
    const cmp = compareProjectedFrames(prev.snap, still.snap, prev.marks, still.marks, distances.length + s);
    stillChanges += cmp.popCount + cmp.travelledMarks;
  }
  return summarizeWay('web', distances.length, comparisons, lateMs, stillChanges);
}

function runIntoGalaxyWay(seed: number): WaySummary {
  const sky = openCatalogue({ seed, fieldRoom: 90e6 });
  const root = universeFrame();
  const home = galaxyIn(sky, root, HOME);
  if (!home.ok) return summarizeWay('into-galaxy', 0, [], [], 0);
  const { frame: goalFrame, record } = home.value;
  const origin = record.place.cell as Vec3;
  const centreMpc: Vec3 = [
    origin[0] + record.place.offset[0] / UNIVERSE_CELL_PC,
    origin[1] + record.place.offset[1] / UNIVERSE_CELL_PC,
    origin[2] + record.place.offset[2] / UNIVERSE_CELL_PC,
  ];
  const tree = new WebTree(origin);
  sky.around(record.place, 12, { etaNow: record.eta, s: 0, origin: record.place }, 3.3e10, (key, rows) => {
    tree.addTile(key, rows);
  });
  tree.ensureBuilt();
  const space = { frame: root, cell: origin };
  const galaxies = new OpenGalaxies(sky, root);
  const universe = new OpenUniverse({ tree, space }, galaxies);
  const selection = new BareSelection(undefined, undefined, undefined, universe);

  const sampleAt = (mpc: number) => {
    const here = move({ frame: root, ...record.place }, [0, 0, mpc * UNIVERSE_CELL_PC]);
    const flyPos: Vec3 = [...here.offset];
    const cam: CameraState = {
      ...defaultCamera(640, 360),
      mode: 'fly',
      fovYDeg: 60,
      digitalZoom: 1,
      flyPos,
      flyQuat: [0, 0, 0, 1],
      place: { at: here, flyPos: [...flyPos] },
    };
    const req = {
      address: 'web',
      time: 0n,
      camera: cam,
      frames: { scene: root, known: [root, goalFrame] },
      bodies: null,
      viewChanged: true,
      debug: { ...DEBUG, showAxesAndDustBox: false, showOctree: false },
    };
    let selected = selection.select(req);
    while (galaxies.make(Infinity)) selected = selection.select(req);
    const eyeMpc: Vec3 = [centreMpc[0], centreMpc[1], centreMpc[2] + mpc];
    const snap = snapshotOf(cam, eyeMpc);
    const marks = extractWebMarks(tree, origin, selected.web.chosenCells, snap);
    return { snap, marks, late: selected.late };
  };

  const steps = [12, 8, 5, 3, 1.5, 0.7, 0.3, 0.12];
  const comparisons = [];
  const lateMs: number[] = [];
  let prev = sampleAt(steps[0]!);
  for (let i = 1; i < steps.length; i++) {
    const next = sampleAt(steps[i]!);
    comparisons.push(compareProjectedFrames(prev.snap, next.snap, prev.marks, next.marks, i));
    lateMs.push(next.late > 0 ? 16.67 : 0);
    prev = next;
  }
  const still = sampleAt(steps.at(-1)!);
  const stillCmp = compareProjectedFrames(prev.snap, still.snap, prev.marks, still.marks, steps.length);
  return summarizeWay('into-galaxy', steps.length, comparisons, lateMs, stillCmp.popCount + stillCmp.travelledMarks);
}

function runToStarWay(seed: number): WaySummary {
  const root = universeFrame();
  const system = makeSystem({ seed: seed * 42, mass: 1, age: 4.6, metals: 0 });
  const frame = systemFrame(system, root, [0, 0, 0]);
  const scene = placed(system, frame, 0n, null);
  const targetBody = scene.spheres.find(b => b.planet && !b.planet.giant) ?? scene.spheres[0]!;
  const targetAu: Vec3 = [targetBody.position[0] / AU, targetBody.position[1] / AU, targetBody.position[2] / AU];

  const sampleAt = (distAu: number) => {
    const eye: Vec3 = [targetAu[0], targetAu[1], targetAu[2] + distAu];
    const cam = flyCam(root, eye, targetAu);
    const snap = snapshotOf(cam, eye);
    const marks: ProjectedMark[] = [];
    for (const sphere of scene.spheres) {
      const world: Vec3 = [sphere.position[0] / AU, sphere.position[1] / AU, sphere.position[2] / AU];
      const proj = projectWorldPoint(snap, world);
      if (!proj) continue;
      const radiusPx = Math.max(0.5, (sphere.radiusM / AU) * snap.focalPx / proj.depthMpc);
      marks.push({
        id: sphere.id,
        place: sphere.id,
        level: radiusPx < 3 ? 'system-dot' : 'system-globe',
        worldMpc: world,
        screenPx: proj.screenPx,
        depthMpc: proj.depthMpc,
        light: Math.max(1e6, sphere.radiusM * sphere.radiusM),
        radiusPx,
      });
    }
    return { snap, marks };
  };

  const distancesAu = [20, 12, 7, 4, 2, 1, 0.4, 0.15];
  const comparisons = [];
  const lateMs: number[] = [];
  let prev = sampleAt(distancesAu[0]!);
  for (let i = 1; i < distancesAu.length; i++) {
    const next = sampleAt(distancesAu[i]!);
    comparisons.push(compareProjectedFrames(prev.snap, next.snap, prev.marks, next.marks, i));
    lateMs.push(0);
    prev = next;
  }
  const still = sampleAt(distancesAu.at(-1)!);
  const stillCmp = compareProjectedFrames(prev.snap, still.snap, prev.marks, still.marks, distancesAu.length);
  return summarizeWay('to-star', distancesAu.length, comparisons, lateMs, stillCmp.popCount + stillCmp.travelledMarks);
}

// source: ESTIMATE, a choice of ground goes on over as many passes as the machine is slow: 40 on an M3
const MOST_PASSES = 4000;
async function runOrbitToGroundWay(seed: number): Promise<WaySummary> {
  const root = universeFrame();
  const system = makeSystem({ seed: seed * 17 + 3, mass: 1, age: 4.6, metals: 0 });
  const frame = systemFrame(system, root, [0, 0, 0]);
  const rock = system.bodies.find(b => b.kind === 'planet' && (b.make === 'rock' || b.make === 'ice')) ?? system.bodies.find(b => b.kind === 'planet')!;
  const scene = placed(system, frame, 0n, null, undefined, rock.id);
  const sphere = scene.spheres.find(s => s.id === rock.id)!;
  const { known } = systemFrames(scene);
  const own = known.find(f => f.id === groundOf(scene, sphere.id))!;
  const radiusM = sphere.radiusM;
  const run = answer([{ id: planetPlan.id, jobs: groundJobs }]);
  const jobs = new Jobs({
    size: 2,
    stop() {},
    run: (source, job, data) => new Promise((resolve, reject) => {
      const reply = run({ id: 1, source, job, data }).reply;
      queueMicrotask(() => {
        if ('made' in reply) resolve(reply.made);
        else reject(new Error(reply.error));
      });
    }),
  });
  try {
    const ground = new FlatBodies(() => {}, () => pageMaker(SIDE, jobs));
    const level = ground.level();
    const camera = defaultCamera(160, 120);
    camera.mode = 'fly';
    const focalPx = cameraFocalPx(camera);
    const eye = {} as Eye;
    const altitudes = [radiusM, radiusM * 0.72, radiusM * 0.5, radiusM * 0.34, radiusM * 0.22, radiusM * 0.14];
    const comparisons = [];
    const lateMs: number[] = [];
    let prevMarks: ProjectedMark[] | undefined;
    let prevSnap: CameraSnapshot | undefined;

    const sampleAltitude = async (altM: number) => {
      const zKm = (radiusM + altM) / 1000;
      const at = {
        address: own.id,
        sphere,
        own,
        view: { eye: [0, 0, zKm] as Vec3, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [Vec3, Vec3, Vec3], widthPx: camera.width, heightPx: camera.height, focalPx },
      } as GroundBody;
      let late = 0;
      let cells: ReturnType<typeof level.here> = [];
      const runPass = () => {
        ground.begin();
        const flat = new FlatScene();
        cells = [...level.here(at, eye)];
        for (const cell of cells) {
          const { errorM, distanceM } = cell.patch;
          level.flat(cell, eye, flat, 0, errorM * focalPx / Math.max(distanceM, 1));
        }
        ground.end();
      };
      for (let settle = 0; settle < MOST_PASSES; settle++) {
        runPass();
        late = ground.late;
        if (!late && !ground.passing && !ground.roomWaits.pages) break;
        await new Promise<void>(resolve => setImmediate(resolve));
      }
      runPass();
      const snap: CameraSnapshot = {
        eyeMpc: [0, 0, zKm],
        right: [1, 0, 0],
        down: [0, 1, 0],
        back: [0, 0, 1],
        focalPx,
        widthPx: camera.width,
        heightPx: camera.height,
      };
      const marks: ProjectedMark[] = [];
      for (const cell of cells) {
        const page = cell.ground.page(cell.patch);
        if (!page || !('pointsM' in page) || !page.pointsM.length) continue;
        const mid = page.pointsM[Math.floor(page.pointsM.length / 2)]!;
        const w: Vec3 = [mid[0] / 1000, mid[1] / 1000, mid[2] / 1000];
        const proj = projectWorldPoint(snap, w);
        if (!proj) continue;
        marks.push({
          id: cell.address,
          place: cell.address,
          level: `ground-L${cell.patch.name.level}`,
          worldMpc: w,
          screenPx: proj.screenPx,
          depthMpc: proj.depthMpc,
          light: 4 ** -cell.patch.name.level,
          radiusPx: 2,
        });
      }
      return { snap, marks, late };
    };

    for (let step = 0; step < altitudes.length; step++) {
      const sample = await sampleAltitude(altitudes[step]!);
      if (prevSnap && prevMarks) {
        comparisons.push(compareProjectedFrames(prevSnap, sample.snap, prevMarks, sample.marks, step));
        lateMs.push(sample.late > 0 ? 16.67 : 0);
      }
      prevSnap = sample.snap;
      prevMarks = sample.marks;
    }

    let stillChanges = 0;
    if (prevSnap && prevMarks) {
      for (let again = 0; again < 2; again++) {
        const still = await sampleAltitude(altitudes.at(-1)!);
        const cmp = compareProjectedFrames(prevSnap, still.snap, prevMarks, still.marks, altitudes.length + 1);
        stillChanges += cmp.popCount + cmp.travelledMarks;
      }
    }
    return summarizeWay('orbit-to-ground', altitudes.length, comparisons, lateMs, stillChanges);
  } finally {
    jobs.stop();
  }
}

function runTurnWay(seed: number): WaySummary {
  const sky = openCatalogue({ seed, fieldRoom: 90e6 });
  const root = universeFrame();
  const origin = placeOf(webCentreMpc).cell;
  const space = { frame: root, cell: origin };
  const tree = new WebTree(origin);
  sky.around(placeOf(webCentreMpc), 12, NOW, LEAST[2]!, (cell, rows) => {
    tree.addTile(cell, rows);
  });
  tree.ensureBuilt();
  const frames = { scene: root, known: [root] };
  const eyeMpc: Vec3 = [webCentreMpc[0], webCentreMpc[1], webCentreMpc[2] + 36];

  const sampleYaw = (yawRad: number) => {
    const lookAt: Vec3 = [
      eyeMpc[0] + 36 * Math.sin(yawRad),
      eyeMpc[1],
      eyeMpc[2] - 36 * Math.cos(yawRad),
    ];
    const cam = flyCam(root, eyeMpc, lookAt);
    const sel = emptyWebSelection();
    makeFrame(
      { roots: ['web'], spaces: [space], levels: { web: webLevel({ tree, space, camera: cam, selection: sel }) } },
      { address: 'web', time: 0n, camera: cam, frames },
      { errorPx: 1, budget: 8192 },
      new FlatScene(),
    );
    const snap = snapshotOf(cam, eyeMpc);
    return { snap, marks: extractWebMarks(tree, origin, sel.chosenCells, snap) };
  };

  const comparisons = [];
  const lateMs: number[] = [];
  let prev = sampleYaw(0);
  for (let i = 1; i <= 8; i++) {
    const next = sampleYaw(i * 0.015);
    comparisons.push(compareProjectedFrames(prev.snap, next.snap, prev.marks, next.marks, i));
    lateMs.push(0);
    prev = next;
  }
  const still = sampleYaw(8 * 0.015);
  const stillCmp = compareProjectedFrames(prev.snap, still.snap, prev.marks, still.marks, 9);
  return summarizeWay('turn', 9, comparisons, lateMs, stillCmp.popCount + stillCmp.travelledMarks);
}

export function checkPlantedPops(): { readonly passed: boolean; readonly checks: readonly PlantedCheck[] } {
  const camA: CameraSnapshot = { eyeMpc: [0, 0, 100], right: [1, 0, 0], down: [0, 1, 0], back: [0, 0, 1], focalPx: 500, widthPx: 320, heightPx: 180 };
  const camB: CameraSnapshot = { ...camA, eyeMpc: [0, 0, 95] };
  const baseWorld: Vec3 = [2, -1, 0];
  const projA = projectWorldPoint(camA, baseWorld)!;
  const projB = projectWorldPoint(camB, baseWorld)!;
  const cleanA: ProjectedMark[] = [{ id: 'g:1', place: '12/0/0/0', level: 'web-L12', worldMpc: baseWorld, screenPx: projA.screenPx, depthMpc: projA.depthMpc, light: 10, radiusPx: 1.5 }];
  const cleanB: ProjectedMark[] = [{ id: 'g:1', place: '12/0/0/0', level: 'web-L12', worldMpc: baseWorld, screenPx: projB.screenPx, depthMpc: projB.depthMpc, light: 10, radiusPx: 1.5 }];
  const clean = compareProjectedFrames(camA, camB, cleanA, cleanB, 1);

  const plantedTravel: ProjectedMark[] = [{ ...cleanB[0]!, screenPx: [projB.screenPx[0] + 6, projB.screenPx[1] + 2] }];
  const travelCmp = compareProjectedFrames(camA, camB, cleanA, plantedTravel, 1);

  const plantedStill: ProjectedMark[] = [{ ...cleanA[0]!, screenPx: [projA.screenPx[0] + 1.5, projA.screenPx[1]] }];
  const stillCmp = compareProjectedFrames(camA, camA, cleanA, plantedStill, 1);

  const prevPic: PictureGrid = { width: 16, height: 16, values: new Float64Array(256).fill(1), place: 'planet/A1', level: 'ground-L0' };
  const nextPic: PictureGrid = { width: 16, height: 16, values: new Float64Array(256).fill(1), place: 'planet/A1', level: 'ground-L0' };
  nextPic.values[8 * 16 + 8] = 0;
  const holeFindings: readonly PopFinding[] = compareWarpedPictures(prevPic, nextPic, (x, y) => [x, y], 1);

  const size = 32;
  const checker = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) checker[y * size + x] = ((x ^ y) & 1) ? 1 : 0;
  const mip = buildMipChain(size, size, 1, checker);
  const foot = footprintFromJacobian(0.02, 0, 0, 0.2);
  const smoothA = sampleMipAnisotropic(mip, 0.25, 0.25, foot)[0]!;
  const smoothB = sampleMipAnisotropic(mip, 0.25 + 1 / size, 0.25, foot)[0]!;
  const shimmerJump = Math.abs(checker[8 * size + 8]! - checker[8 * size + 9]!);
  const filteredJump = Math.abs(smoothA - smoothB);

  const checks: PlantedCheck[] = [
    { name: 'clean-baseline', caught: clean.popCount === 0 && clean.travelledMarks === 0, cause: undefined, size: clean.maxTravelPx },
    { name: 'planted-mark-travel', caught: travelCmp.findings.some(f => f.cause === 'mark-travel'), cause: travelCmp.findings[0]?.cause, size: travelCmp.maxTravelPx },
    { name: 'planted-still-drift', caught: stillCmp.findings.some(f => f.cause === 'still-drift'), cause: stillCmp.findings[0]?.cause, size: stillCmp.maxTravelPx },
    { name: 'planted-hole', caught: holeFindings.some(f => f.cause === 'hole'), cause: holeFindings[0]?.cause, size: holeFindings[0]?.size ?? 0 },
    { name: 'planted-shimmer', caught: shimmerJump > 0.5 && filteredJump < 0.05, cause: 'shimmer', size: shimmerJump },
  ];
  return { passed: checks.every(c => c.caught), checks };
}

export async function measureStandardWays(
  seed = 1,
  requested: readonly StandardWay[] = STANDARD_WAYS,
  withPlanted = false,
): Promise<UnseenReport> {
  const ways: WaySummary[] = [];
  for (const way of requested) {
    if (way === 'web') ways.push(runWebWay(seed));
    else if (way === 'into-galaxy') ways.push(runIntoGalaxyWay(seed));
    else if (way === 'to-star') ways.push(runToStarWay(seed));
    else if (way === 'orbit-to-ground') ways.push(await runOrbitToGroundWay(seed));
    else if (way === 'turn') ways.push(runTurnWay(seed));
  }
  const totalPops = ways.reduce((s, w) => s + w.popCount, 0);
  const maxPopSize = ways.reduce((m, w) => Math.max(m, w.maxPopSize), 0);
  const maxTravelPx = ways.reduce((m, w) => Math.max(m, w.maxTravelPx), 0);
  const totalLateMs = ways.reduce((s, w) => s + w.totalLateMs, 0);
  const totalStillChanges = ways.reduce((s, w) => s + w.stillChanges, 0);
  return {
    seed,
    ways,
    totalPops,
    maxPopSize,
    maxTravelPx,
    totalLateMs,
    totalStillChanges,
    ...withPlanted && { planted: checkPlantedPops() },
  };
}
