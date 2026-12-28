import { describe, expect, it } from 'vitest';
import { choose } from '../../../../../../src/kinds/land/planet/land/ground/choose';
import { PageTable } from '../../../../../../src/kinds/land/planet/land/page/table';
import { groundHeight, sheet, world } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { DROWNED_KM, WORLDS, landOf, wetGround } from '../../../../../../src/makers/land/planet-sites/living/record';
import { livingScene } from '../../../../../../src/kinds/land/planet/living/example';
import { viewAxes } from '../../../../../../src/engine/render/camera/flight/view-axes';
import { systemFrames } from '../../../../../../src/engine/simulate/worlds/scene';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';
import { cameraFocalPx, cameraPlace, defaultCamera, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';
import { convert, convertVector } from '../../../../../../src/core/physics/frames/coordinates';
import { MILKY_WAY_KPC_PER_UNIT as k } from '../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import type { GroundView } from '../../../../../../src/kinds/land/planet/land/ground/ask';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';
import { place, unit } from '../../../../../body/poses';

describe('pages under a deep sea', () => {
  it('are not made finer: a boat needs a tenth of what it asked for', () => {
    const scene = livingScene('wet'), R = 6200, w = world(landOf(WORLDS.wet)!, R * 1e3), frames = flightFrames(k, systemFrames(scene)), ground = frames.solid!.find(x => x.frame.id.endsWith('/world'))!.ground, worldSphere = scene.spheres.find(x => x.id === 'world')!;
    const gh = groundHeight(w, 4);
    let seaDir: Vector3 = [1, 0, 0];
    for (let i = 0; i < 64; i++) {
      const a = i * 2.399963, z = 1 - (2 * i + 1) / 64, r = Math.sqrt(1 - z * z), d: Vector3 = [r * Math.cos(a), r * Math.sin(a), z];
      if (gh(d) < -1500) { seaDir = d; break; }
    }
    const ref: Vector3 = Math.abs(seaDir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const east = unit([ref[1] * seaDir[2] - ref[2] * seaDir[1], ref[2] * seaDir[0] - ref[0] * seaDir[2], ref[0] * seaDir[1] - ref[1] * seaDir[0]]);
    const pitch = -4 * Math.PI / 180;
    const fwdG = unit(east.map((x, i) => x * Math.cos(pitch) + seaDir[i]! * Math.sin(pitch)) as Vector3);
    const eyeG = seaDir.map(x => x * (R + 0.004) * 1e3) as Vector3;
    const eyeS = convertVector(eyeG, ground, scene.frame).map((x, i) => x + worldSphere.position[i]!) as Vector3;
    const camera = { ...defaultCamera(300, 188), focalLength_mm: undefined, ...place(scene, k, eyeS, convertVector(fwdG, ground, scene.frame) as Vector3, convertVector(seaDir, ground, scene.frame) as Vector3, 45) } as CameraState;
    const view: GroundView = { eye: convert(cameraPlace(camera, frames), ground).offset.map(x => x / 1e3) as Vector3, axes: viewAxes(camera, frames, ground) as [Vector3, Vector3, Vector3], focalPx: cameraFocalPx(camera), widthPx: 300, heightPx: 188 };
    const count = (drowned?: number) => {
      const table = new PageTable(3600), low = new Float32Array(3600), high = new Float32Array(3600);
      for (let turn = 0; turn < 27; turn++) {
        const need = choose(table, { low, high, ...(drowned === undefined ? {} : { drowned }) }, 0, R, [view], 1.2, 3000).filter(r => r.slot < 0);
        if (!need.length) break;
        for (const { name } of need) { if (table.used > 3300) return table.used; const s = table.take(name, turn, true); if (s < 0) continue; let a = Infinity, b = -Infinity; const h = sheet(w, name.face, name.level, name.i * 64, name.j * 64, 3, 3).h; for (const x of h) { a = Math.min(a, x); b = Math.max(b, x); } low[s] = a / 1e3 - 0.2; high[s] = b / 1e3 + (name.level < 6 ? 3 : 0.02); }
      }
      return table.used;
    };
    expect(wetGround(landOf(WORLDS.wet)!)).toBe(true);
    const all = count(), few = count(DROWNED_KM);
    expect(few).toBeLessThan(all / 4);
  }, 60000);
});
