// The page of tools/measure/ray-cost.mjs: draws one counted frame of a scene and hands out what each ray of the march did.
import { Engine } from './engine';
import { drawOffscreen } from './offscreen';
import { MOVES, find, type Move } from './scenes';

interface Volume { halfW: number; halfH: number; vt?: { stats: GPUBuffer } }
declare global { interface Window { rayCost?: { open: typeof open; view: typeof view } } }
let engine: Engine;
async function open(width: number, height: number, settings: Record<string, unknown>) {
  const canvas = document.getElementById('galaxy-canvas') as HTMLCanvasElement; canvas.width = width; canvas.height = height;
  drawOffscreen(); engine = await Engine.open(canvas, width, height); engine.settings(settings);
  engine.device.addEventListener('uncapturederror', e => console.error(e.error.message));
}
/** Words of every ray, `words` each, rows first; `across` is the length of a row in the buffer. */
async function view(id: string, move: Move, frame: number, words: number, across: number, settleMs: number) {
  const scene = find([id])[0]!, why = await engine.load(scene); if (why) return { why };
  const settled = await engine.settle(settleMs);
  engine.pose(move, frame, MOVES[move].frames);
  const counters = await engine.counters();
  const volume = (engine as unknown as { session: { renderer: { resources?: { dustVolume?: Volume } } } }).session.renderer.resources?.dustVolume, stats = volume?.vt?.stats;
  if (!volume || !stats) return { why: 'no march' };
  const d = engine.device, b = d.createBuffer({ size: stats.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = d.createCommandEncoder();
  e.copyBufferToBuffer(stats, 0, b, 0, stats.size); d.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ);
  const all = new Uint32Array(b.getMappedRange()), w = volume.halfW, h = volume.halfH, out = new Uint32Array(w * h * words);
  for (let y = 0; y < h; y++) out.set(all.subarray(12 + y * across * words, 12 + (y * across + w) * words), y * w * words);
  b.destroy(); const bytes = new Uint8Array(out.buffer); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { width: w, height: h, settled, counters, data: btoa(s) };
}
window.rayCost = { open, view };
