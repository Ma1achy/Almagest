import { framePair } from './frame-pair';
// The page the command drives (tools/measure/page.html): opens a subject and hands out its raw numbers. Nothing is decided here.
import { heard } from '../../core/spawn';
import { Engine } from './engine';
import { Toy } from './toy';
import { Runner, pageStepMs, type BlockOptions, type Raw } from './runner';
import { MOVES, find, type Move, type Scene } from './scenes';
import { Tap, tapDevices } from './tap';
import { drawOffscreen } from './offscreen';
import { belongs } from './modules';
import { account } from './timeline';
import type { Subject } from './subject';
import type { Picture } from './picture';

type Save = (name: string, base64: string) => Promise<void>;
async function png(p: Picture): Promise<string> {
  const c = new OffscreenCanvas(p.width, p.height); c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0);
  const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s);
}
const refresh = async () => { const t: number[] = []; let last = 0; for (let k = 0; k < 24; k++) { const now = await Promise.race([new Promise<number>(r => requestAnimationFrame(r)), new Promise<number>(r => setTimeout(() => r(NaN), 500))]); if (k) t.push(now - last); last = now; } const m = t.filter(Number.isFinite).sort((a, b) => a - b); return m.length > 10 ? 1000 / m[m.length >> 1]! : null; };

async function open(o: { subject: 'engine' | 'toy'; width: number; height: number; tap: boolean; resources?: boolean; offscreen: boolean }) {
  const canvas = document.getElementById('galaxy-canvas') as HTMLCanvasElement, taps: { tap: Tap; device: GPUDevice }[] = []; canvas.width = o.width; canvas.height = o.height; if (o.offscreen) drawOffscreen();
  const resources = o.resources ? new (await import('./frame-resources')).FrameResources() : undefined;
  if (o.tap) tapDevices({ resources }, (tap, device) => { taps.push({ tap, device }); tap.begin(-1); });
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), info = adapter?.info, subject: Subject = o.subject === 'toy' ? await Toy.open(canvas) : await Engine.open(canvas, o.width, o.height), runner = new Runner(subject);
  heard(subject.device.lost.then(l => { if (l.reason !== 'destroyed') console.error(`the graphics device was lost: ${l.message}`); }), 'The loss of the device could not be told'); subject.device.addEventListener('uncapturederror', e => console.error(e.error.message));
  runner.tap = taps.find(t => t.device === subject.device)?.tap ?? null; let scene: Scene | null = null;
  const save = (dir: string) => async (name: string, p: Picture) => { const file = `${dir}/${name}.png`; await (globalThis as unknown as { measureSave: Save }).measureSave(file, await png(p)); return file; };
  return {
    about: async () => ({ subject: subject.name, vendor: info?.vendor ?? '', architecture: info?.architecture ?? '', description: info?.description ?? '', fallback: info?.isFallbackAdapter ?? null, features: [...subject.device.features].map(String), stepMs: pageStepMs(), refreshHz: await refresh(), dpr: devicePixelRatio, agent: navigator.userAgent, cores: navigator.hardwareConcurrency, boot: subject.boot() }),
    /** What was compiled and uploaded before the first frame. */
    started: async () => { const f = runner.tap ? await runner.tap.finish() : []; return account(f).bursts; },
    async load(id: string) { scene = find([id])[0]!; const t = Date.now(), why = await subject.load(scene); if (why) return { why, firstMs: null, settledMs: null, stillLoading: [] as string[], drawnSize: subject.drawnSize() }; subject.pose('rest', 0, 1); subject.draw(); await subject.device.queue.onSubmittedWorkDone(); const firstMs = Date.now() - t, s = await subject.settle(120000); return { why: null, firstMs, settledMs: s === null ? null : Date.now() - t, stillLoading: subject.loading(), drawnSize: subject.drawnSize() }; },
    size: (w: number, h: number) => subject.size(w, h), drawnSize: () => subject.drawnSize(), loading: () => subject.loading(), probe: (n?: number) => runner.probe(n), settle: (ms: number) => subject.settle(ms), switches: () => subject.switches(), turn: (n: string, on: boolean) => subject.turn(n, on), settings: (p: Record<string, unknown>) => subject.settings(p),
    async block(b: BlockOptions & { restMs?: number }): Promise<Raw> { if (b.restMs) await new Promise(r => setTimeout(r, b.restMs)); return runner.block(b); },
    pictures: (move: Move, dir: string, p: { frames?: number; keep?: number[] } = {}) => runner.pictures(move, { ...p, save: save(dir) }),
    /** Stamped frames, free running as the timed ones: the frame's cost and its passes come from the same frames. */
    async profile(move: Move, p: { frames?: number; split?: boolean; stopMs?: number } = {}) {
      runner.quiet = false; runner.tap ??= new Tap(subject.device); runner.tap.options = { stamps: true, split: p.split }; const raw = await runner.block({ move, drive: 'free', frames: p.frames, stopMs: p.stopMs }), frames = runner.heard, numbers = (v: (number | null)[]) => v.filter((x): x is number => x !== null);
      return { ...account(frames, numbers(raw.cost), numbers(raw.cpu)), uploads: frames.map(f => Object.values(f.bytes).reduce((a, b) => a + b, 0)), by: frames.reduce<Record<string, number>>((s, f) => { for (const [k, v] of Object.entries(f.bytes)) s[k] = (s[k] ?? 0) + v; return s; }, {}) };
    },
    /** Leaves out the passes of a module, or none; both arms of such a test run through the tap. */
    drop: (module: string | null) => { if (!runner.tap) throw Error('open the page with the tap'); runner.tap.options = module ? { drop: { test: (n: string) => belongs(n).module === module } as RegExp } : {}; runner.quiet = false; },
    /** How a timed block is listened to: not at all, counting only, or with stamps. A tap that was there from the start goes on keeping the memory book. */
    listen(how: 'none' | 'count' | 'stamps') { if (how !== 'none') { runner.tap ??= new Tap(subject.device, { now: performance.now.bind(performance) }); runner.tap.options = { stamps: how === 'stamps' }; } runner.quiet = how === 'none'; },
    counters: () => subject.counters(),
    memory: () => { const m = subject.memory(), t = runner.tap; return { liveBytes: m?.liveBytes ?? t?.live ?? 0, peakBytes: m?.peakBytes ?? t?.peak ?? 0, owners: Object.fromEntries([...(t?.owners ?? [])].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])) }; },
    /** The middle of a move, march steps for each ray. */
    async heatAt(move: Move, dir: string) {
      const n = MOVES[move].frames;
      subject.pose(move, n >> 1, n);
      const h = await subject.heat?.();
      if (!h) return null;
      const { picture } = await import('../../engine/debug-picture');
      const { describeRow } = await import('../../engine/volume/march-view');
      const frame = runner.tap?.inventory && subject.replay ? await framePair(runner.tap, () => subject.replay!()) : null;
      const steps = picture('steps', h.width, h.height, h.values);
      const s = h.values.sort(), p99 = s[Math.floor(.99 * (s.length - 1))]!;
      const slow = h.rows?.filter(r => r.ms !== null).sort((a, b) => b.ms! - a.ms!)[0];
      const time = h.time && slow ? { file: await save(dir)('row-ms', h.time), maxMs: h.time.max, hottest: describeRow(slow) } : null;
      return { file: await save(dir)('heat', steps), unit: h.unit, p50: s[s.length >> 1]!, p99, most: steps.max, rows: h.rows, time, frame };
    },
    close: () => { runner.tap?.remove(); subject.close(); },
  };
}
export type Page = Awaited<ReturnType<typeof open>>;
declare global { interface Window { measureOpen?: typeof open; measure?: Page } }
window.measureOpen = async o => window.measure = await open(o);
