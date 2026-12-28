import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import traverseSource from '../../../../../../src/engine/render/volume/shaders/vt-traverse.wgsl?raw';
import {
  positionAt, childFrame, convert, convertVector, PC_PER_AU, PC_PER_KM, move, separationPc, settle, universeFrame,
  type Frame, type FramePosition, type Vec3,
} from '../../../../../../src/core/physics/frames/coordinates';
import {
  aimCamera, cameraPlace, defaultCamera, flyBy,
  type CameraState,
} from '../../../../../../src/engine/render/camera/flight/state';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { systemFrames, twoSuns } from '../../../../../../src/engine/simulate/worlds/scene';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';
import { VT_LEVEL_BIAS, VT_LEVEL_MAX, vtCellSize } from '../../../../../../src/universe/web/lattice';
import { VT_SYSTEM_ROWS, VtSysRow } from '../../../../../../src/engine/render/volume/layout';
import { systemAnchor } from '../../../../../../src/engine/render/volume/scene/origin';
import { VtTree } from '../../../../../../src/engine/render/volume/tree/index';
import { rayMissPx } from './aim';
import { SKIN, sweepBall } from '../../../../../../src/engine/simulate/solid/space';
import { mulberry32 } from '../../../../../../src/makers/cosmos/galaxy/presets/from-votes-photometric';

const PC_PER_M = PC_PER_KM / 1000;
const distPc = (a: FramePosition, b: FramePosition) => Math.hypot(...separationPc(a, b));

function buildHierarchy(galaxyCell: Vec3 = [6000, -6400, 4800]) {
  const universe = universeFrame();

  const rotG = [0.6, -0.8, 0, 0.8, 0.6, 0, 0, 0, 1] as const;
  const rotB = [1, 0, 0, 0, 0.8, -0.6, 0, 0.6, 0.8] as const;
  const galaxy = childFrame(universe, {
    id: 'galaxy-far', kind: 'galaxy', unitPc: 4600,
    cell: galaxyCell, offset: [250000, -500000, 125000], rotation: [...rotG], radius: 50,
  });
  const system = childFrame(galaxy, {
    id: 'sys-far', kind: 'system', unitPc: PC_PER_AU,
    offset: [-1.7331, 0.0412, 0.0043], radius: 20000,
  });
  const body = childFrame(system, {
    id: 'world-far', kind: 'body', unitPc: PC_PER_KM,
    offset: [1.0, -0.25, 0.02], radius: 50000,
  });
  const ground = childFrame(body, {
    id: 'world-far/ground', kind: 'body', unitPc: PC_PER_M,
    offset: [0, 0, 0], rotation: [...rotB], radius: 7_000_000,
  });
  const known: Frame[] = [universe, galaxy, system, body, ground];
  return { universe, galaxy, system, body, ground, known };
}

describe('Local precision, frame crossings and camera-relative rays', () => {
  it('resolves 1 mm locally at distant addresses and carries signed universe cells at corners', () => {
    for (const cell of [[6000, -6400, 4800], [1_000_000, -1_000_000, 500_000]] as Vec3[]) {
      const { ground, universe, galaxy, known } = buildHierarchy(cell);
      const a = positionAt(ground, [6_371_000, 0, 0]);
      const b = positionAt(ground, [6_371_000, 0.001, 0]);
      expect(distPc(a, b) / PC_PER_M).toBeCloseTo(0.001, 9);
      expect(convert(b, universe).offset).toEqual(convert(a, universe).offset);
      const frames = { scene: galaxy, known };
      const flyPos = convert(a, galaxy).offset;
      const cam: CameraState = { ...defaultCamera(), mode: 'fly', flyPos, place: { at: a, flyPos } };
      flyBy(cam, convertVector([0, 0.001, 0], ground, galaxy), frames);
      expect(cam.flyPos).toEqual(flyPos);
      expect(distPc(cameraPlace(cam, frames), b) / PC_PER_M).toBeLessThan(1e-9);

      const cornerA = positionAt(universe, [499_999.999, -499_999.999, 499_999.999], cell);
      const cornerB = move(cornerA, [0.002, -0.002, 0.002]);
      expect(cornerB.cell).toEqual([cell[0] + 1, cell[1] - 1, cell[2] + 1]);
      const sep = separationPc(cornerA, cornerB);
      expect(sep[0]).toBeCloseTo(0.002, 10);
      expect(sep[1]).toBeCloseTo(-0.002, 10);
      expect(sep[2]).toBeCloseTo(0.002, 10);
    }
  });

  it('prevents frame-border thrashing via LEAVE = 1.25 hysteresis across 2,000 boundary oscillations', () => {
    const { body, ground, known } = buildHierarchy();
    const reach = ground.radius;
    let p: FramePosition = settle(positionAt(body, [0, 0, 0.99 * (reach / 1000)]), known);
    expect(p.frame.id).toBe(ground.id);

    let switches = 0;

    for (let i = 0; i < 2000; i++) {
      const targetR = (i % 2 === 0 ? 1.24 : 0.98) * reach;
      const curR = Math.hypot(...p.offset);
      const k = targetR / curR - 1;
      const next = settle(move(p, [p.offset[0] * k, p.offset[1] * k, p.offset[2] * k]), known);
      if (next.frame.id !== p.frame.id) switches++;
      p = next;
    }
    expect(switches).toBe(0);
    expect(p.frame.id).toBe(ground.id);

    const beforeLeave = p;
    const kLeave = (1.26 * reach) / Math.hypot(...p.offset) - 1;
    const afterLeave = settle(move(p, [p.offset[0] * kLeave, p.offset[1] * kLeave, p.offset[2] * kLeave]), known);
    expect(afterLeave.frame.id).toBe(body.id);
    expect(Math.abs(distPc(beforeLeave, afterLeave) / PC_PER_M - (1.26 - 0.98) * reach)).toBeLessThan(1e-6);
  });

  it('reverses 10,000 local steps and checks 5,000 seeded transfers across five frames', () => {
    const { universe, galaxy, system, body, ground, known } = buildHierarchy([6000, -6400, 4800]);
    const rng = mulberry32(0xa14a6e57);

    const startGround = positionAt(ground, [6_371_000, 12.345, -6.789]);
    let p: FramePosition = startGround;
    const stepsGround: Vec3[] = [];
    for (let i = 0; i < 5000; i++) {
      const scaleM = 10 ** (-3 + rng() * 7.7);
      const dir: Vec3 = [rng() - 0.5, rng() - 0.5, rng() - 0.5];

      const pull = p.frame.id === ground.id
        ? p.offset.map((x, k) => (startGround.offset[k]! - x) * 1e-3)
        : [0, 0, 0];
      const stepG: Vec3 = [dir[0] * scaleM + pull[0]!, dir[1] * scaleM + pull[1]!, dir[2] * scaleM + pull[2]!];
      stepsGround.push(stepG);
      const stepInFrame = convertVector(stepG, ground, p.frame);
      p = settle(move(p, stepInFrame), known);
    }

    for (let i = stepsGround.length - 1; i >= 0; i--) {
      const s = stepsGround[i]!;
      const back = convertVector([-s[0], -s[1], -s[2]], ground, p.frame);
      p = settle(move(p, back), known);
    }
    expect(p.frame.id).toBe(ground.id);

    const driftGroundM = distPc(p, startGround) / PC_PER_M;
    expect(driftGroundM).toBeLessThan(1e-5);

    const waypoints: FramePosition[] = [
      startGround,
      positionAt(body, [0, 0, 25000]),
      positionAt(system, [4.2, -1.3, 0.5]),
      positionAt(galaxy, [0.4, -0.9, 0.1]),
      positionAt(universe, [120000, -340000, 80000], [6012, -6395, 4803]),
    ];
    let q: FramePosition = startGround;
    const visitedFrames = new Set<string>([q.frame.id]);
    for (let i = 0; i < 5000; i++) {
      const wp = waypoints[Math.floor(rng() * waypoints.length)]!;
      const wpInQ = convert(wp, q.frame);

      const frac = i % 25 === 24 ? 1 : 0.15 + 0.7 * rng();
      const delta: Vec3 = [
        (wpInQ.cell[0] - q.cell[0]) * q.frame.cellSize + (wpInQ.offset[0] - q.offset[0]),
        (wpInQ.cell[1] - q.cell[1]) * q.frame.cellSize + (wpInQ.offset[1] - q.offset[1]),
        (wpInQ.cell[2] - q.cell[2]) * q.frame.cellSize + (wpInQ.offset[2] - q.offset[2]),
      ];
      const step = delta.map(x => x * frac) as Vec3;
      const end = settle(move(q, step), known);
      const walkedPc = distPc(q, end);
      const askedPc = Math.hypot(...step) * q.frame.unitPc;
      expect(Math.abs(walkedPc - askedPc)).toBeLessThan(1e-9 + 1e-13 * askedPc);
      expect(end.cell.every(Number.isSafeInteger)).toBe(true);
      if (end.frame.cellSize) expect(Math.max(...end.offset.map(Math.abs))).toBeLessThanOrEqual(end.frame.cellSize / 2);
      q = end;
      visitedFrames.add(q.frame.id);
    }
    expect([...visitedFrames].sort()).toEqual([universe.id, galaxy.id, system.id, body.id, ground.id].sort());
  });

  it('stops a high-speed flyBy step on the front surface of a planet instead of tunneling through it', () => {
    const scene = twoSuns();
    const frames = flightFrames(K, systemFrames(scene));
    const world = scene.spheres.find(s => s.id === 'world')!;
    const solid = frames.solid!.find(s => s.frame.id.endsWith('/world'))!;

    const startSys: Vec3 = [world.position[0] - (world.radiusM + 10_000_000), world.position[1], world.position[2]];
    const cam: CameraState = { ...defaultCamera(1600, 900), mode: 'fly', flyQuat: [0, 0, 0, 1] };
    const startPlace = settle(positionAt(scene.frame, startSys), frames.known);
    cam.flyPos = [...convert(startPlace, frames.scene).offset];
    cam.place = { at: startPlace, flyPos: [...cam.flyPos] };

    const stepScene = convertVector([25_000_000, 0, 0], scene.frame, frames.scene);
    flyBy(cam, stepScene, frames);

    const endInGround = convert(cameraPlace(cam, frames), solid.ground).offset;
    const startInGround = convert(startPlace, solid.ground).offset;
    const dEnd = Math.hypot(...endInGround);
    const dirEnd: [number, number, number] = [endInGround[0] / dEnd, endInGround[1] / dEnd, endInGround[2] / dEnd];
    const terrainH = solid.height ? solid.height(dirEnd) : 0;
    const altitudeM = (dEnd - solid.radius - terrainH) * (solid.ground.unitPc / PC_PER_M);

    const dotFront = endInGround[0] * startInGround[0] + endInGround[1] * startInGround[1] + endInGround[2] * startInGround[2];
    expect(dotFront).toBeGreaterThan(0);
    expect(altitudeM).toBeCloseTo(0.005, 3);
  });

  it('keeps the smooth sphere sweep on the incoming side of a long chord', () => {
    const hit = sweepBall(100, [-1e10, 96, 0], [2e10, 0, 0])!;
    expect(hit.n[0]).toBeCloseTo(-0.28, 12);
    expect(hit.n[1]).toBeCloseTo(0.96, 12);
    expect(Math.hypot(...hit.at)).toBeCloseTo(100 + SKIN, 12);
    expect(sweepBall(100, [-1e10, 100.1, 0], [2e10, 0, 0])).toBeUndefined();
    expect(sweepBall(100, [-101, 0, 0], [-1, 0, 0])).toBeUndefined();
  });

  it('hits the first oblique chord in either body order and clears a near miss', () => {
    const scene = childFrame(universeFrame(), { id: 'test', kind: 'system', unitPc: PC_PER_M });
    const solids = [0, 500].map(x => {
      const frame = childFrame(scene, { id: String(x), kind: 'body', unitPc: PC_PER_M, offset: [x, 0, 0], radius: 150 });
      return { frame, ground: frame, radius: 100, height: () => -1 };
    });
    const known = [scene, ...solids.map(s => s.frame)];
    for (const solid of [solids, [...solids].reverse()]) {
      const ground = solid.find(s => s.frame.id === '0')!.frame;
      const flyPos: Vec3 = [-99.005, 0, 0];
      const resting: CameraState = { ...defaultCamera(), mode: 'fly', flyPos, place: { at: positionAt(ground, flyPos), flyPos } };
      flyBy(resting, [2e10, 0, 0], { scene, solid, known });
      expect(resting.flyPos![0]).toBeCloseTo(-99.005, 9);
      const fly = (y: number) => {
        const cam: CameraState = { ...defaultCamera(), mode: 'fly', flyPos: [-1e10, y, 0] };
        flyBy(cam, [2e10, 0, 0], { scene, solid, known });
        return cam.flyPos!;
      };
      expect(fly(99.1)).toEqual([1e10, 99.1, 0]);
      for (const y of [0, 96]) {
        const end = fly(y);
        expect(end[0]).toBeCloseTo(-Math.sqrt(99.005 ** 2 - y ** 2), 5);
        expect(end[1]).toBeCloseTo(y, 6);
      }
    }
  });

  it('subtracts the f32 camera anchor on each supported volume level and its neighbours', () => {
    const tree = new VtTree();
    tree.addSystem({
      rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0],
      aabbLo: [-800, -800, -800], aabbHi: [800, 800, 800],
      rootLevel: 1 - VT_LEVEL_BIAS, maxLevel: VT_LEVEL_MAX, kpcPerUnit: K, tableRow: 0, eyeRow: 0,
    });

    const cell0 = Math.fround(vtCellSize(1));
    const cases: Vec3[] = [[-0.08222222, -0.05654321, 0.0123456], [-2.2222222, -0.7654321, 0.0123456]];
    for (const local of cases) {
      const table = new Float32Array(4 * VT_SYSTEM_ROWS);
      table.set([1, 2, 1, 1], 4 * VtSysRow.fieldScale);
      table.set([1, 25, K, 1], 4 * VtSysRow.misc);
      new Uint32Array(table.buffer).set(new Uint32Array(systemAnchor(table, local).buffer), 4 * VtSysRow.anchor);

      const nodes: [number, number, number, number][] = [];
      for (let level = 1 - VT_LEVEL_BIAS; level <= VT_LEVEL_MAX; level++) {
        const e = cell0 * 2 ** (1 - level);
        for (const d of [0, 1, -1]) {
          const coords = local.map(x => Math.floor(x / e) + d) as Vec3;
          nodes.push([coords[0], coords[1], coords[2], level]);
        }
      }

      const code = `${traverseSource.replace(/atomic<u32>/g, 'u32')}
        @group(0) @binding(0) var<storage, read_write> result: array<f32>;
        @compute @workgroup_size(1) fn main() {
          ${nodes.map((n, i) => `{
            var node: VtNode;
            node.cell = vec4i(${n[0]}, ${n[1]}, ${n[2]}, ${n[3] + VT_LEVEL_BIAS});
            let rel = vt_box_rel(0u, node);
            result[${3 * i}] = rel.x;
            result[${3 * i + 1}] = rel.y;
            result[${3 * i + 2}] = rel.z;
          }`).join('\n')}
        }`;
      const result = new Float32Array(3 * nodes.length).fill(NaN);
      new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, {
        0: [result],
        1: [tree.systemBuffer(), undefined, undefined, table],
      });

      nodes.forEach((n, i) => {
        const level = n[3];
        const e = cell0 * 2 ** (1 - level);

        const tol = 4e-7 * e;
        for (let a = 0; a < 3; a++) {
          const want = n[a]! * e - local[a]!;
          expect(Math.abs(result[3 * i + a]! - want), `local=${local} level=${level} axis=${a}: got ${result[3 * i + a]} want ${want}`).toBeLessThan(tol);
        }
      });
    }
  });

  it('keeps a locked target at a 1e-15 rad field even when absolute f32 coordinates would coincide', () => {
    const f = Math.fround;
    const eyePos: Vec3 = [-1.7331, 0.0412, 0.0043];
    const target: Vec3 = [0.15, -0.22, 0.008];
    const cam: CameraState = { ...defaultCamera(1600, 1600), mode: 'fly', flyPos: [...eyePos], fovYDeg: 1e-15 * 180 / Math.PI };
    aimCamera(cam, target);

    expect(rayMissPx(cam, target, 612.5, -411.5)).toBeLessThan(0.01);
    expect(f(target[0] + 1e-15)).toBe(f(target[0]));
  });
});
