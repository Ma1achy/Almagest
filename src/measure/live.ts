// A few numbers in the running engine, and a capture to keep. Loaded only when asked for (address: measure=live); without it nothing
// of this module, not even its code, is in the page. The look is plain on purpose: the interface is designed elsewhere and may read
// `LiveNumbers` instead.
import { misses, spread, type Spread } from './stats';
import { Tap, type FrameRecord } from './tap';
import { account, frameGpuMs, type Accounted } from './timeline';

export interface LiveNumbers { /** ms between display callbacks. */ frame: Spread | null; /** Union of the passes on the chip; null without stamps. */ chip: Spread | null; missed: number; modules: { name: string; ms: number }[] }
export interface Live { numbers(): LiveNumbers; /** The next frames in full. */ capture(frames?: number): Promise<Accounted & { at: string; frames: number; between: (number | null)[] }>; close(): void }
const KEEP = 120;

export function startLive(device: () => GPUDevice | undefined, host: HTMLElement | null = document.body): Live {
  let tap: Tap | null = null, on: GPUDevice | undefined, raf = 0, last = 0, index = 0, open = true, records: FrameRecord[] = [], shown = 0; const between: number[] = [];
  let taking: { left: number; from: FrameRecord[]; between: (number | null)[]; done: (r: FrameRecord[]) => void } | null = null;
  const line = host ? Object.assign(document.createElement('div'), { id: 'measure-live' }) : null, words = document.createElement('span'), save = Object.assign(document.createElement('button'), { type: 'button', textContent: 'save' });
  if (line) { line.style.cssText = 'position:fixed;left:8px;top:8px;z-index:9;font:11px/1.4 ui-monospace,monospace;color:#ddd;background:#000a;padding:2px 6px'; save.style.cssText = 'font:inherit;color:inherit;background:none;border:0;padding:0 0 0 8px;text-decoration:underline;cursor:pointer'; line.append(words, save); host!.append(line); }
  const numbers = (): LiveNumbers => { const a = account(records); return { frame: spread(between), chip: spread(records.map(frameGpuMs)), missed: misses(between, 60, 2).missed, modules: a.modules.slice(0, 6).map(m => ({ name: m.name, ms: m.span.p50 })) }; };
  const tick = (now: number) => {
    if (!open) return; raf = requestAnimationFrame(tick); const d = device(); if (d !== on) { tap?.remove(); on = d; tap = d ? new Tap(d, { stamps: true }) : null; records = []; }
    if (last && !document.hidden) { between.push(now - last); if (between.length > KEEP) between.shift(); } if (taking) taking.between.push(last ? now - last : null); last = document.hidden ? 0 : now;
    // Stamps come back a few frames later: only frames that have left the ring are read.
    if (tap) { tap.begin(index++); const done = tap.frames.splice(0, Math.max(0, tap.frames.length - 6)); records.push(...done); if (taking) { taking.from.push(...done); taking.left -= done.length; if (taking.left <= 0) { taking.done(taking.from); taking = null; } } if (records.length > KEEP) records.splice(0, records.length - KEEP); }
    if (line && now - shown > 500) { shown = now; const n = numbers(); words.textContent = `${n.frame ? `${n.frame.p50.toFixed(1)} ms, 95th ${n.frame.p95.toFixed(1)}` : '-'}${n.chip ? `, chip ${n.chip.p50.toFixed(1)}` : ''}, missed ${n.missed} of ${between.length}`; }
  };
  const live: Live = {
    numbers,
    async capture(frames = 120) { const gaps: (number | null)[] = [], from = await new Promise<FrameRecord[]>(done => { taking = { left: frames, from: [], between: gaps, done }; }); return { ...account(from, gaps.filter((x): x is number => x !== null)), at: new Date().toISOString(), frames: from.length, between: gaps }; },
    close() { open = false; cancelAnimationFrame(raf); tap?.remove(); line?.remove(); },
  };
  save.onclick = async () => { save.disabled = true; const c = await live.capture(); const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(c, null, 1)], { type: 'application/json' })), download: `frames-${c.at.replace(/[:.]/g, '-')}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); save.disabled = false; };
  raf = requestAnimationFrame(tick); return live;
}
