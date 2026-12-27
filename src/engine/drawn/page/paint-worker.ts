// Draws the first engine's pages off the page's thread: made once for a scene, asked again when the eye has turned.
import type { Camera } from '../lines/camera';
import type { PageAsk } from '../lines/page/index';
import { PagePicture } from '../lines/page/picture';
import { penRows, quadRows, stampRows, type Stamp } from '../lines/galaxy/placed';
import type { FirstSheets } from '../lines/galaxy/scene';
import { recalled, type KeptIndex } from '../sheets/kept';
/** `base`: where the sheets are fetched from. */
export interface PageSetup { ask: PageAsk; sheets: FirstSheets; fill: number[]; base: string }
export interface PageView { cam: Camera; spare: [number, number]; far: number; time: number }
export interface PageRows { pens: Float32Array<ArrayBuffer>; quads: Float32Array<ArrayBuffer>; stamps: Record<Stamp['sheet'], Float32Array<ArrayBuffer>> }
let picture: PagePicture | undefined, setup: PageSetup;
/** The run of a merger that was made before, if it was. */
async function kept({ ask, base }: PageSetup) { if (!ask.P.merger) return; try { const [index, all] = await Promise.all([fetch(`${base}drawn/mergers.json`).then(r => r.json() as Promise<KeptIndex>), fetch(`${base}drawn/mergers.bin`).then(r => r.arrayBuffer())]); return recalled(ask.P, index, new Int16Array(all)); } catch (e) { console.warn('Drawn page: the kept mergers failed to load; this one is run.', e); return; } }
self.onmessage = async ({ data }: MessageEvent<PageView & { setup?: PageSetup }>) => {
  if (data.setup) { setup = data.setup; picture = undefined; } picture ??= new PagePicture(setup.ask, setup.sheets, setup.fill, data.cam, await kept(setup));
  const p = picture.view(data.cam, data.spare, data.far, data.time), rows: PageRows = { pens: penRows(p).rows, quads: quadRows(p.quads ?? []), stamps: { dots: stampRows(p, 'dots', 64, 32, setup.fill).rows, knots: stampRows(p, 'knots', 48, 16).rows, cores: stampRows(p, 'cores', 128, 9).rows, sparks: stampRows(p, 'sparks', 64, 12).rows, pieces: stampRows(p, 'pieces', 32, 32).rows } };
  self.postMessage(rows, { transfer: [rows.pens, rows.quads, ...Object.values(rows.stamps)].map(v => v.buffer) });
};
