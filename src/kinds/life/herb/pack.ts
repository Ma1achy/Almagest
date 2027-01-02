import { heldFile, type HeldFile } from '../../../core/loading/held-file';
import { noteFault } from '../../../core/workers/spawn';
import type { Made } from '../../../makers/shared/records/things';
import '../../../makers/life/flora/forest/more';
import { PLANT, type PlantId } from '../../../makers/life/flora/herbs/records';
import { TROPICS } from '../../../makers/life/flora/herbs/tropics';
import { WANTS } from '../../../makers/life/flora/herbs/wants';
import { ALL_WORDS, STROKES, strokes } from './strokes';

// source: OURS, plants that grow together are in one file: those of a made world by its name, the others by what they want of water, warmth and light
export function packOf(id: PlantId): string {
  const [world, own] = id.split(':'), wants = WANTS[id];
  if (own) return world!;
  if (id in TROPICS) return 'tropics';
  if (!wants) return PLANT[id].low < -1 ? 'hanging' : /^(litter|fallen)-/.test(id) ? 'litter' : 'apart';
  const [wet] = wants.wet, [warmC] = wants.T, [light] = wants.light;
  return wet > 0.9 ? 'water' : warmC < 3 ? 'cold' : light < 0.5 ? 'shade' : wet < 0.3 ? 'dry' : 'meadow';
}
const packs = new Map<string, PlantId[]>();
for (const id of Object.keys(PLANT) as PlantId[]) { const pack = packOf(id), had = packs.get(pack); if (had) had.push(id); else packs.set(pack, [id]); }
export const PACKS: ReadonlyMap<string, readonly PlantId[]> = packs;
const files = new Map<string, HeldFile>([...PACKS.keys()].map(pack => [pack, heldFile('strokes of ' + pack, () => new URL(`./strokes/${pack}.bin`, import.meta.url))]));

export function heldStrokes(id: PlantId): Made {
  const pack = PLANT[id] && packOf(id), together = pack && PACKS.get(pack), file = pack && files.get(pack)?.bytes();
  if (!together || !file) return strokes(id);
  if (!file.ok || file.value.byteLength !== 4 * ALL_WORDS * together.length) {
    noteFault(`The strokes of ${pack} are laid here, since their file is not to be read`, file.ok ? `${file.value.byteLength} bytes for ${together.length} plants` : file.error.message);
    return strokes(id);
  }
  const at = 4 * ALL_WORDS * together.indexOf(id);
  return { index: new Uint32Array(0), words: new Uint32Array(file.value.slice(at, at + 4 * ALL_WORDS)), corners: 6 * STROKES[0] };
}
