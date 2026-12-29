import { describe, expect, it } from 'vitest';
import { choose } from '../../../src/photometric/body/land/choose';
import { PageTable } from '../../../src/photometric/body/land/table';
import { world } from '../../../src/photometric/body/land/relief';
import { sheet } from '../../../src/photometric/body/land/relief';
import { DROWNED_KM, WORLDS, landOf, wetGround } from '../../../src/photometric/body/living/record';
import { viewOf } from '../../living/alone';
import { viewAxes } from '../../../src/photometric/body/frame';
import { systemFrames } from '../../../src/photometric/body/scene';
import { flightFrames } from '../../../src/photometric/scene/frames';
import { cameraFocalPx, cameraPlace } from '../../../src/core/camera';
import { convert } from '../../../src/core/frames';
import { MILKY_WAY_KPC_PER_UNIT as k } from '../../../src/photometric/milky-way';
import type { GroundView } from '../../../src/photometric/body/land/ask';
import type { V3 } from '../../../src/photometric/body/light';

describe('pages under a deep sea', () => {
  it('are not made finer: a boat needs a tenth of what it asked for', () => {
    const v = viewOf({ world: 'wet', sun: 25, height: 0.004, pitch: -4 }, k, 300, 188), R = 6200, w = world(landOf(WORLDS.wet)!, R * 1e3), frames = flightFrames(k, systemFrames(v.scene)), ground = frames.solid!.find(x => x.frame.id.endsWith('/world'))!.ground;
    const view: GroundView = { eye: convert(cameraPlace(v.camera, frames), ground).offset.map(x => x / 1e3) as V3, axes: viewAxes(v.camera, frames, ground) as [V3, V3, V3], focalPx: cameraFocalPx(v.camera), widthPx: 300, heightPx: 188 };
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
