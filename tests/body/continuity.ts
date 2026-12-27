import { cameraFocalPx, defaultCamera, type CameraState } from '../../src/core/camera';
import type { V3 } from '../../src/core/sunlight';
import { convertVector } from '../../src/core/frames';
import { finestLevel } from '../../src/core/cube';
import { groundHeight, world } from '../../src/kinds/planet/land/relief';
import type { Contents } from '../../src/engine/frame-contents';
import { AU_M, fedHole, systemFrames, twoSuns, type BodyScene } from '../../src/engine/body/scene';
import { placed, systemFrame } from '../../src/engine/body/system';
import { livingScene } from '../../src/kinds/planet/living/example';
import { MILKY_WAY_KPC_PER_UNIT as K, SUN_POSITION, sunPose } from '../../src/makers/galaxy/milky-way';
import { steps } from '../../src/universe/clock';
import { sceneFrame } from '../../src/universe/scene-frames';
import { makeSystem } from '../../src/universe/systems/make';
import { cross, place, sphere, unit } from './poses';

export const paths = ['rings', 'plane', 'moon', 'crowd', 'binary', 'hole', 'ground', 'wide', 'narrow'] as const;
export type Path = typeof paths[number];
const add = (a: V3, b: V3, scale: number) => a.map((x, i) => x + b[i]! * scale) as V3;

export function flight(path: Path, width: number, height: number) {
  const giant = path === 'rings' || path === 'plane' || path === 'moon';
  const system = path === 'crowd' ? makeSystem({ seed: 5, mass: 1, age: 4.6, metals: 0 }) : null;
  const frame = system && systemFrame(system, sceneFrame(K), SUN_POSITION);
  const original = giant ? livingScene('giant') : path === 'hole' ? fedHole() : twoSuns();
  if (giant) original.dust = [{ star: 'sun a', level: 1, pole: [0, 0, 1] }];
  const ground = path === 'ground' && sphere(original, 'world');
  const heightM = ground && groundHeight(world(ground.land!, ground.radiusM), finestLevel(ground.radiusM));
  let before: BodyScene | null = null;
  return (t: number): { scene: BodyScene | null; camera: CameraState } => {
    const camera = { ...defaultCamera(width, height), focalLength_mm: undefined };
    if (path === 'wide' || path === 'narrow') {
      Object.assign(camera, sunPose(8 * t, 0, (path === 'wide' ? 120 : 2) * (1 - t / 4)));
      return { scene: null, camera };
    }
    const time = steps(t);
    let scene = { ...original, time };
    let eye: V3, centre: V3, up: V3 = [0, 0, 1];
    if (system && frame) {
      eye = [AU_M, (.1 + .1 * t) * AU_M, .2 * AU_M];
      centre = [0, 0, 0]; camera.fovYDeg = 45;
      scene = placed(system, frame, time, eye, undefined, undefined, { focalPx: cameraFocalPx(camera), before: before?.spheres ?? [] });
    } else {
      const target = path === 'hole' ? original.spheres[0]! : sphere(original, 'world');
      centre = target.position;
      if (giant) up = target.spin!.pole;
      const east = unit(cross(up, [0, 1, 0]));
      const incline = path === 'plane' ? .4 - .8 * t : .4;
      const direction = unit(add(east, up, incline));
      const distance = path === 'rings' ? 5 * 500 ** (1 - t) : path === 'hole' ? 16 - 4 * t : 8 - t;
      if (heightM) {
        const turned = systemFrames(scene).solid.find(x => x.frame.id === scene.frame.id + '/world')!.ground;
        const out = convertVector(direction, turned, scene.frame) as V3;
        eye = add(centre, out, target.radiusM + heightM(direction) + 500 - 100 * t);
        up = convertVector(up, turned, scene.frame) as V3;
      } else eye = add(centre, direction, distance * target.radiusM);
      if (path === 'moon') {
        const across = cross(up, direction);
        const position = add(add(centre, direction, 4 * target.radiusM), across, (t - .5) * 3 * target.radiusM);
        scene.spheres = scene.spheres.map(s => s.id === 'moon' ? { ...s, position } : s);
      }
    }
    Object.assign(camera, place(scene, K, eye, add(centre, eye, -1), up, 45));
    before = scene;
    return { scene, camera };
  };
}

export function required(path: Path) {
  if (path === 'rings' || path === 'plane' || path === 'moon') return ['rings/world/0', 'rings/world/1'];
  if (path === 'hole') return ['hole'];
  if (path === 'binary' || path === 'ground') return ['balls/world', 'air', 'ground/world', 'balls/sun a', 'balls/sun b'];
  if (path === 'crowd') return ['balls'];
  return ['nearStars'];
}

export interface Sample extends Contents { light: Record<string, number> }
export function flicker(frames: Sample[], expected: string[] = []) {
  const issues: { frame: number; key: string; reason: string }[] = [];
  const samples = frames.map(f => ({ ...Object.fromEntries(f.parts.map(k => [k, 1])), ...f.counts }));
  for (const key of expected) if (!samples[0]?.[key]) issues.push({ frame: 0, key, reason: 'missing' });
  const falls = new Map<string, { frame: number; from: number; to: number }>();
  frames.forEach((f, i) => {
    const old = frames[i - 1];
    if (!old) return;
    const smooth = (key: string) => {
      const a = old.radiusPx[key], b = f.radiusPx[key];
      if (a === undefined || b === undefined || Math.abs(a - b) <= 1) return true;
      const prior = frames[i - 2]?.radiusPx[key];
      if (!prior || a <= 0 || b <= 0) return false;
      return Math.abs(Math.log(b / a) - Math.log(a / prior)) < .1;
    };
    for (const key of new Set([...Object.keys(samples[i - 1]!), ...Object.keys(samples[i]!)])) {
      const a = samples[i - 1]![key] ?? 0, b = samples[i]![key] ?? 0;
      if (!smooth(key) && !expected.includes(key)) { falls.delete(key); continue; }
      if (a === b) continue;
      const fall = falls.get(key);
      if (!a || !b || key in f.radiusPx || expected.includes(key) && key !== 'nearStars') {
        issues.push({ frame: i, key, reason: a + ' to ' + b });
        falls.delete(key);
      } else if (b < a) {
        falls.set(key, { frame: fall?.frame ?? i, from: fall?.from ?? a, to: b });
      } else if (fall && b >= fall.from) {
        issues.push({ frame: fall.frame, key, reason: fall.from + ' to ' + fall.to + ' to ' + b });
        falls.delete(key);
      }
    }
    for (const [key, now] of Object.entries(f.light)) {
      const was = old.light[key];
      // source: one photographic stop doubles the light.
      if (!Number.isFinite(now) || was !== undefined && smooth(key) && Math.max(was, now) > 2 * Math.min(was, now))
        issues.push({ frame: i, key, reason: 'light ' + was + ' to ' + now });
    }
  });
  return issues;
}

export function pictureLight(path: Path, scene: BodyScene | null, frame: Contents, pixels: ArrayLike<number>, width: number, height: number) {
  const light: Record<string, number> = {};
  const read = (key: string, dx = 0) => {
    const x = Math.round(width / 2 + dx), y = Math.floor(height / 2);
    if (x < 1 || x >= width - 1 || y < 1 || y >= height - 1) return;
    let total = 0;
    for (let v = y - 1; v <= y + 1; v++) for (let u = x - 1; u <= x + 1; u++) {
      const k = (v * width + u) * 4;
      total += pixels[k]! + pixels[k + 1]! + pixels[k + 2]!;
    }
    light[key] = total / 27;
  };
  if (!scene || path === 'crowd') read('sky');
  else if (path === 'hole') read('hole');
  else {
    read('world');
    const ring = scene.spheres.find(b => b.id === 'world')?.ring;
    const outerPx = frame.radiusPx['rings/world'];
    if (ring && outerPx) {
      const innerPx = outerPx * ring.inner / ring.outer;
      if (outerPx - innerPx >= 3) read('rings/world', (innerPx + outerPx) / 2);
    }
  }
  return light;
}
