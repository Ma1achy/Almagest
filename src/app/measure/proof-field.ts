import { cameraRotationMatrix, type CameraState } from '../../core/camera';
import { dot, len, sub, unit, type V3 } from '../../engine/solid/vec';
import { keyOf, mpcOf, openCatalogue } from '../../universe/catalogue';
import { spacing, TOP } from '../../universe/field';
import { LAW_LEVELS } from '../../universe/hosts';
import { TILE, type GalaxyRecord } from '../../universe/interface';
import { axesOf } from '../../universe/sky';
import { findPlace } from '../bench/places';
import { Missing } from './proof';

export function fieldProbe(record: GalaxyRecord, seed: number) {
  const sky = openCatalogue({ seed });
  const home = sky.recordNow(findPlace('disc').where.galaxy, record.eta);
  const back = sub(mpcOf(home.place), mpcOf(record.place));
  const look = unit(axesOf(record.axis, record.turn).map(axis => dot(axis, back)) as V3);
  const repeat = sky.recordNow(record.address, record.eta);
  const bytes = (r: GalaxyRecord) => new TextEncoder().encode(JSON.stringify(r));
  const a = bytes(record), b = bytes(repeat);
  let changed = Math.abs(a.length - b.length);
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) changed++;
  const level = LAW_LEVELS[0], widthMpc = TILE * spacing(level);
  const local = record.address.cell.map(x => Math.floor(x * spacing(record.address.level) / widthMpc)) as V3;
  const origins = [local, [local[0] + TOP / widthMpc, local[1], local[2]], [local[0], local[1] - TOP / widthMpc, local[2]]] as V3[];
  return { look, async read(camera: CameraState, yieldFrame: () => Promise<void>) {
    const rotation = cameraRotationMatrix(camera);
    const backCos = dot(look, [-rotation[6]!, -rotation[7]!, -rotation[8]!]);
    const skies = [];
    for (const origin of origins) {
      await yieldFrame();
      const tile = sky.hosts(level, origin);
      if (tile.expected == null) throw new Missing('No halo rate for this tile');
      const octants = Array<number>(8).fill(0);
      for (let i = 0; i < tile.count; i++) {
        let octant = 0;
        for (let axis = 0; axis < 3; axis++) if (tile.at[i * 3 + axis]! >= widthMpc / 2) octant |= 1 << axis;
        octants[octant]!++;
      }
      const separationMpc = widthMpc * Math.min(...origins.filter(p => p !== origin).map(p => len(sub(p, origin))));
      skies.push({ octants, expected: tile.expected, separationMpc, radiusMpc: Math.sqrt(3) * widthMpc / 2 });
    }
    return { address: keyOf(record.address), recordBytes: a.length, changed, backCos, skies };
  } };
}
